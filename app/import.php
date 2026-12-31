<?php
declare(strict_types=1);

const APV_FIELDS = [
    'apv_no' => ['label' => 'APV number', 'required' => true, 'names' => ['apv no', 'apv number', 'apv', 'apv #', 'voucher no', 'voucher number', 'document no', 'document number']],
    'apv_date' => ['label' => 'Date', 'required' => false, 'names' => ['date', 'apv date', 'voucher date', 'document date']],
    'doctor' => ['label' => 'Doctor', 'required' => true, 'names' => ['doctor', 'doctor name', 'physician', 'physician name', 'payee', 'name of doctor', 'name']],
    'gross' => ['label' => 'Gross PF', 'required' => true, 'names' => ['gross pf', 'gross', 'pf', 'pf amount', 'professional fee', 'gross amount', 'amount']],
    'deductions' => ['label' => 'Other deductions', 'required' => false, 'names' => ['other deductions', 'deductions', 'deduction', 'less']],
    'particulars' => ['label' => 'Patient', 'required' => false, 'names' => ['patient', 'patient name', 'particulars', 'description', 'remarks']],
    'paid' => ['label' => 'Paid amount', 'required' => false, 'names' => ['paid amount', 'amount paid', 'paid']],
    'balance' => ['label' => 'Balance', 'required' => false, 'names' => ['balance', 'balance due', 'unpaid']],
];
const DOCTOR_FIELDS = [
    'name' => ['label' => 'Doctor', 'required' => true, 'names' => ['doctor', 'doctor name', 'name', 'physician', 'payee']],
    'tin' => ['label' => 'TIN', 'required' => false, 'names' => ['tin', 'tin no']],
    'rate' => ['label' => 'Tax rate', 'required' => false, 'names' => ['tax rate', 'tax rate %', 'rate', 'ewt', 'ewt rate', 'withholding tax rate']],
    'account_no' => ['label' => 'Account number', 'required' => false, 'names' => ['account no', 'account number', 'acct no', 'bank account', 'sb account no']],
    'account_name' => ['label' => 'Account name', 'required' => false, 'names' => ['account name', 'acct name']],
];

function read_rows(string $bytes, string $filename): array
{
    if ($bytes === '') throw new UserError('This file is empty.');
    if (preg_match('/\.csv$/i', $filename)) return parse_csv($bytes);
    if (!preg_match('/\.xlsx$/i', $filename)) throw new UserError('Use an .xlsx or .csv file. For an older .xls file, choose Save As in Excel and pick .xlsx.');
    return read_xlsx($bytes);
}

function parse_csv(string $text): array
{
    if (str_starts_with($text, "\xEF\xBB\xBF")) $text = substr($text, 3);
    // Excel's plain "CSV" option saves names like Peña in the Windows character set.
    if (!preg_match('//u', $text)) $text = (string) @iconv('CP1252', 'UTF-8//IGNORE', $text);
    $first = strtok($text, "\r\n") ?: '';
    $sep = ',';
    foreach ([';', "\t"] as $s) if (substr_count($first, $s) > substr_count($first, $sep)) $sep = $s;
    $rows = $row = [];
    $cur = '';
    $quoted = false;
    for ($i = 0, $n = strlen($text); $i < $n; $i++) {
        $ch = $text[$i];
        if ($quoted) {
            if ($ch !== '"') $cur .= $ch;
            elseif (($text[$i + 1] ?? '') === '"') { $cur .= '"'; $i++; }
            else $quoted = false;
        } elseif ($ch === '"' && trim($cur) === '') { $quoted = true; $cur = ''; }
        elseif ($ch === $sep) { $row[] = trim($cur); $cur = ''; }
        elseif ($ch === "\n") { $row[] = trim($cur); $rows[] = $row; $row = []; $cur = ''; }
        elseif ($ch !== "\r") $cur .= $ch;
    }
    if ($quoted) throw new UserError('This CSV has an unclosed quotation mark, so it can’t be read safely. Save it again from Excel.');
    if ($cur !== '' || $row) { $row[] = trim($cur); $rows[] = $row; }
    if (count($rows) > 20000) throw new UserError('This file has more than 20,000 rows. Split it into smaller files.');
    return $rows;
}

function guess_columns(array $row, array $fields): array
{
    $heads = array_map(fn($h) => trim(preg_replace('/\s+/', ' ', preg_replace('/[._:()]/', ' ', strtolower((string) $h)))), $row);
    $map = [];
    foreach ($fields as $key => $f) {
        foreach ($f['names'] as $name) {
            foreach ($heads as $i => $h) {
                if ($h === $name && !in_array($i, $map, true)) { $map[$key] = $i; continue 3; }
            }
        }
    }
    return $map;
}

/** Printed reports often place a heading a column or two away from its data; move each heading over the data. */
function align_headings(array $rows, int $at): array
{
    $heads = $rows[$at] ?? [];
    $filled = [];
    foreach (array_slice($rows, $at + 1, 50) as $r) foreach ($r as $i => $v) if ($v !== '') $filled[$i] = true;
    $cols = array_keys(array_filter($heads, fn($h) => trim((string) $h) !== ''));
    $out = array_fill(0, max([count($heads), ...array_map(fn($i) => $i + 1, array_keys($filled))]), '');
    foreach ($cols as $n => $c) {
        $to = $c;
        if (!isset($filled[$c])) {
            $from = $n ? $cols[$n - 1] + 1 : 0;
            $until = ($cols[$n + 1] ?? count($out)) - 1;
            for ($d = 1; $d <= count($out); $d++) {
                foreach ([$c - $d, $c + $d] as $i) if ($i >= $from && $i <= $until && isset($filled[$i]) && $out[$i] === '') { $to = $i; break 2; }
            }
        }
        $out[$to] = trim(preg_replace('/\s+/', ' ', (string) $heads[$c]));
    }
    foreach ($out as $i => $h) if ($h === '' && isset($filled[$i])) $out[$i] = 'Column ' . ($i + 1);
    return $out;
}

/** Find the heading row and match columns to fields. $chosen overrides guesses: field => column index or null. */
function match_columns(array $rows, array $fields, array $chosen = []): array
{
    $best = 0;
    $bestScore = -1;
    foreach (array_slice($rows, 0, 25) as $i => $row) {
        $score = count(guess_columns($row, $fields)) * 100 + (count(array_filter($row, fn($v) => $v !== '')) > 1 ? 1 : 0);
        if ($score > $bestScore) { $best = $i; $bestScore = $score; }
    }
    $headings = align_headings($rows, $best);
    $map = guess_columns($headings, $fields);
    $missing = [];
    foreach ($fields as $key => $f) {
        if (array_key_exists($key, $chosen)) {
            if (is_int($chosen[$key]) && $chosen[$key] >= 0) $map[$key] = $chosen[$key]; else unset($map[$key]);
        }
        if ($f['required'] && !isset($map[$key])) $missing[] = $f['label'];
    }
    return ['headerRow' => $best, 'headings' => $headings, 'map' => $map, 'missing' => $missing];
}

/** Amount on the report's own total line, to check nothing was missed. */
function report_total(array $rows, array $match): ?int
{
    if (!isset($match['map']['gross'])) return null;
    for ($i = count($rows) - 1; $i > $match['headerRow']; $i--) {
        if (preg_grep('/^\s*(grand )?total\b/i', array_map('strval', $rows[$i]))) return to_centavos($rows[$i][$match['map']['gross']] ?? '') ?: null;
    }
    return null;
}

/** Turn sheet rows into APV rows, each with its own list of problems. */
function parse_apvs(array $rows, array $match): array
{
    $out = [];
    for ($i = $match['headerRow'] + 1, $n = count($rows); $i < $n; $i++) {
        $row = $rows[$i];
        $at = fn(string $f) => isset($match['map'][$f]) ? $row[$match['map'][$f]] ?? '' : '';
        if (!array_filter($row, fn($v) => $v !== '')) continue;
        $apv = trim((string) $at('apv_no'));
        $doctor = trim((string) $at('doctor'));
        $gross = to_centavos($at('gross'));
        $total = '/^(grand |sub)?\s*total\b/i';
        if (preg_match($total, $apv)) continue;
        if ($apv === '' && ($doctor === '' || preg_match($total, $doctor))) {
            // Skip total and signature lines, but never drop an unexplained amount silently.
            if ($gross && !preg_grep('/total/i', array_map('strval', $row)))
                $out[] = ['row' => $i + 1, 'apv_no' => '', 'doctor' => '', 'gross' => $gross, 'billed' => $gross, 'paid' => 0, 'deductions' => 0, 'apv_date' => '', 'particulars' => '', 'problems' => ['No APV number or doctor']];
            continue;
        }
        $raw = $at('deductions');
        $deductions = $raw === '' || $raw === '-' ? 0 : to_centavos($raw);
        $date = to_date($at('apv_date'));
        $problems = [];
        if ($apv === '' || $apv === '#ERROR') $problems[] = 'No APV number';
        if ($doctor === '' || $doctor === '#ERROR') $problems[] = 'No doctor';
        if (!$gross) $problems[] = 'Gross PF isn’t a valid amount';
        if ($deductions === null) $problems[] = 'Deductions isn’t a valid amount';
        // Paid means already paid to the doctor, so only the rest is owed.
        $billed = $gross;
        $paid = in_array($at('paid'), ['', '-'], true) ? 0 : to_centavos($at('paid'));
        if ($paid === null || ($gross && $paid > $gross)) $problems[] = 'Paid amount isn’t valid';
        elseif ($gross && $paid === $gross) $problems[] = 'Already paid in full';
        elseif ($gross) {
            $gross -= $paid;
            if ($at('balance') !== '' && to_centavos($at('balance')) !== $gross) $problems[] = 'Balance doesn’t match PF less paid';
        }
        if ($date === null) $problems[] = 'Date isn’t readable';
        $out[] = ['row' => $i + 1, 'apv_no' => $apv, 'doctor' => $doctor, 'gross' => $gross, 'billed' => $billed, 'paid' => $paid, 'deductions' => $deductions, 'apv_date' => $date ?? '', 'particulars' => (string) $at('particulars'), 'problems' => $problems];
    }
    return $out;
}
