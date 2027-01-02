<?php
declare(strict_types=1);

// After approval the payments are made by hand in Security Bank. Its transaction list is imported here,
// matched to approved batches by account number and amount, and turned into the PF summary.

const RESULT_FIELDS = [
    'ref' => ['label' => 'Local Ref. No.', 'required' => true, 'names' => ['local ref no', 'local reference no', 'local ref number', 'reference no', 'reference number', 'ref no']],
    'amount' => ['label' => 'Amount', 'required' => true, 'names' => ['amount']],
    'account_no' => ['label' => 'Destination Account No.', 'required' => true, 'names' => ['destination account no', 'destination account number']],
    'date' => ['label' => 'Date Created', 'required' => true, 'names' => ['date created', 'transaction date', 'date']],
    'status' => ['label' => 'Status', 'required' => true, 'names' => ['status']],
    'name' => ['label' => 'Name', 'required' => false, 'names' => ['name']],
    'reason' => ['label' => 'Reason', 'required' => false, 'names' => ['reason', 'remarks']],
];

/** What the bank's wording means for the payment. */
function pay_state(string $status): string
{
    if (preg_match('/invalid|blocked|reject|disapproved|fail|cancel/i', $status)) return 'failed';
    return preg_match('/\bprocessed\b/i', $status) ? 'paid' : 'pending';
}

/** @return array transactions, oldest first */
function read_results(array $sheets): array
{
    $lines = [];
    $found = false;
    foreach ($sheets as $rows) {
        $m = match_columns($rows, RESULT_FIELDS);
        if ($m['missing']) continue;
        $found = true;
        for ($i = $m['headerRow'] + 1; $i < count($rows); $i++) {
            $at = fn(string $f) => isset($m['map'][$f]) ? $rows[$i][$m['map'][$f]] ?? '' : '';
            $ref = trim((string) $at('ref'));
            $amount = to_centavos($at('amount'));
            $account = is_float($at('account_no')) ? '' : preg_replace('/[\s\'’-]/u', '', (string) $at('account_no'));
            if ($ref === '' || !$amount || !preg_match('/^\d+$/D', $account)) continue; // totals and headings
            $status = trim((string) $at('status'));
            $lines[] = ['ref' => $ref, 'amount' => $amount, 'account_no' => $account, 'date' => to_date($at('date')) ?: '', 'status' => $status, 'state' => pay_state($status),
                'name' => trim((string) $at('name')), 'reason' => trim((string) $at('reason'))];
        }
    }
    if (!$found) throw new UserError('This doesn’t look like a Security Bank result. It needs the headings Local Ref. No., Amount, Destination Account No., Date Created and Status.');
    usort($lines, fn($a, $b) => $a['date'] <=> $b['date']);
    return $lines;
}

/** The ways a doctor's lines may have been paid: all together, by department, or one by one. */
function payable_groups(array $apvs, string $reason): array
{
    $depts = [];
    foreach ($apvs as $a) $depts[$a['department']][] = $a;
    // The bank's reason usually names the department, such as "PF CASH NOVEMBER 2026".
    uksort($depts, fn($a, $b) => (stripos($reason, (string) $b) !== false) <=> (stripos($reason, (string) $a) !== false));
    $groups = [];
    foreach ($depts as $d) $groups[] = $d;
    foreach ($depts as $d) foreach ($d as $a) $groups[] = [$a];
    if (count($depts) > 1) $groups[] = $apvs;
    return $groups;
}

/**
 * Match transactions to approved batches. Changes nothing.
 * $batches: id, code, approved (date), payments, apvs (with net and pay_state). $known: saved results by reference.
 */
function match_results(array $lines, array $batches, array $known): array
{
    $out = ['items' => [], 'same' => 0, 'earlier' => 0, 'other' => 0];
    usort($batches, fn($a, $b) => $a['id'] <=> $b['id']);
    foreach ($lines as $l) {
        if ($old = $known[$l['ref']] ?? null) {
            if ($old['status'] === $l['status']) { $out['same']++; continue; }
            $known[$l['ref']]['status'] = $l['status'];
            foreach ($batches as &$b) foreach ($b['apvs'] as &$a) if (($a['pay_ref'] ?? null) === $l['ref']) $a['pay_state'] = $l['state'];
            unset($a, $b);
            $out['items'][] = ['type' => 'update', 'doctor' => $old['doctor'], 'batch' => $old['batch'], 'batch_id' => $old['batch_id'], 'doctor_id' => $old['doctor_id'], 'covers' => "Was: {$old['status']}", 'apvs' => []] + $l;
            continue;
        }
        $to = [];
        foreach ($batches as $i => $b) foreach ($b['payments'] as $p) if (bare_account($p['account_no']) === bare_account($l['account_no'])) $to[] = [$i, $p];
        if (!$to) { $out['other']++; continue; }
        $to = array_values(array_filter($to, fn($t) => $l['date'] !== '' && $l['date'] >= $batches[$t[0]]['approved']));
        if (!$to) { $out['earlier']++; continue; }
    
        if ($l['name'] !== '') {
            $named = array_values(array_filter($to, fn($t) => same_person(person_key($t[1]['doctor']), person_key($l['name']))));
            if (!$named) { $out['items'][] = ['type' => 'problem', 'doctor' => $to[0][1]['doctor'], 'covers' => "The bank names {$l['name']}, but this account belongs to {$to[0][1]['doctor']}"] + $l; continue; }
            $to = $named;
        }
        $find = function (array $states) use ($to, $batches, $l): array {
            $hits = [];
            foreach ($to as [$i, $p]) {
                $apvs = array_values(array_filter($batches[$i]['apvs'], fn($a) => $a['doctor_id'] === $p['doctor_id'] && in_array($a['pay_state'], $states, true)));
                foreach (payable_groups($apvs, $l['reason']) as $g) if (array_sum(array_column($g, 'net')) === $l['amount']) { $hits[$p['doctor_id']] ??= [$i, $p, $g]; break; }
            }
            return array_values($hits);
        };
        $hits = $find(['', 'failed']);
        $names = implode(' or ', array_unique(array_map(fn($t) => $t[1]['doctor'], $to)));
        if (count($hits) !== 1) {
            if ($hits) $why = 'Several doctors share this account and are owed this amount';
            elseif ($find(['paid', 'pending'])) $why = $l['state'] === 'failed' ? 'This amount already has another payment' : 'This amount already has a payment. Possible double payment';
            else $why = 'The amount doesn’t match what is owed';
            $out['items'][] = ['type' => 'problem', 'doctor' => $names, 'covers' => $why] + $l;
            continue;
        }
        [$i, $p, $g] = $hits[0];
        $ids = array_column($g, 'id');
        foreach ($batches[$i]['apvs'] as &$a) if (in_array($a['id'], $ids, true)) { $a['pay_state'] = $l['state']; $a['pay_ref'] = $l['ref']; }
        unset($a);
        $item = ['type' => 'match', 'doctor' => $p['doctor'], 'batch' => $batches[$i]['code'], 'batch_id' => $batches[$i]['id'], 'doctor_id' => $p['doctor_id'],
            'covers' => implode(', ', array_unique(array_column($g, 'department'))), 'apvs' => $ids] + $l;
        $known[$l['ref']] = ['status' => $l['status']] + $item;
        $out['items'][] = $item;
    }
    return $out;
}

function review_results(array $user, array $sheets): array
{
    $batches = [];
    foreach (rows("SELECT b.*, (SELECT MAX(at) FROM events WHERE batch_id=b.id AND action='approved') approved_at FROM batches b WHERE status='approved'") as $b) {
        $d = batch_details($b, $user);
        $batches[] = ['id' => $b['id'], 'code' => $b['code'], 'approved' => date('Y-m-d', strtotime((string) $b['approved_at'])), 'payments' => $d['payments'], 'apvs' => $d['apvs']];
    }
    $known = array_column(rows('SELECT r.*, b.code batch, p.doctor FROM bank_results r JOIN batches b ON b.id=r.batch_id JOIN payments p ON p.batch_id=r.batch_id AND p.doctor_id=r.doctor_id'), null, 'ref');
    $lines = read_results($sheets);
    if (!$batches) throw new UserError('No batch has been approved yet. The bank result is matched to approved batches.');
    return match_results($lines, $batches, $known);
}

function import_results(array $user, array $sheets, array $query): array
{
    return transaction(function () use ($user, $sheets, $query) {
        $r = review_results($user, $sheets);
        $ready = array_filter($r['items'], fn($i) => $i['type'] !== 'problem');
        if (!$ready) throw new UserError('No payments are ready to import.');
        if ((string) count($ready) !== ($query['expected'] ?? '')) throw new UserError('Some payments changed since you reviewed them. Review the file again.', 409);
        $counts = [];
        foreach ($ready as $i) {
            if ($i['type'] === 'update') q('UPDATE bank_results SET status=?, state=?, date=? WHERE ref=?', $i['status'], $i['state'], $i['date'], $i['ref']);
            else {
                q('INSERT INTO bank_results (ref,batch_id,doctor_id,amount,account_no,date,status,state) VALUES (?,?,?,?,?,?,?,?)', $i['ref'], $i['batch_id'], $i['doctor_id'], $i['amount'], $i['account_no'], $i['date'], $i['status'], $i['state']);
                $id = (int) db()->lastInsertId();
                foreach ($i['apvs'] as $a) q('UPDATE apvs SET result_id=? WHERE id=?', $id, $a);
            }
            $counts[$i['batch_id']] = ($counts[$i['batch_id']] ?? 0) + 1;
        }
        $file = text_input($query['filename'] ?? '', 'File name', 250);
        foreach ($counts as $b => $n) log_event($user, 'bank result imported', $b, null, $n . ($n === 1 ? ' payment' : ' payments') . " ($file)");
        return ['imported' => count($ready), 'batch' => array_key_first($counts)];
    });
}

/** The PF summary as a workbook: totals by department, then every payment. */
function build_summary(array $b): string
{
    $state = ['paid' => 'Paid', 'pending' => 'Pending', 'failed' => 'Failed', '' => 'Not paid yet'];
    $depts = $lines = [];
    foreach ($b['apvs'] as $a) {
        $depts[$a['department']][$a['pay_state']] = ($depts[$a['department']][$a['pay_state']] ?? 0) + $a['net'];
        $l = &$lines[$a['department'] . '|' . $a['doctor_id'] . '|' . $a['result_id']];
        $l ??= ['net' => 0] + $a;
        $l['net'] += $a['net'];
        unset($l);
    }
    ksort($depts, SORT_STRING | SORT_FLAG_CASE);
    uasort($lines, fn($x, $y) => strcasecmp($x['department'], $y['department']) ?: strcasecmp($x['doctor'], $y['doctor']));
    $bank = array_column($b['payments'], null, 'doctor_id');
    $head = fn(array $h) => array_map(fn($x) => [$x, 1], $h);
    $num = fn(int $c) => [pesos($c), 3];
    $signed = function (string $label, string $action) use ($b): array {
        foreach ($b['events'] as $e) if ($e['action'] === $action) return [[$label, 1], [$e['user'], 0], [date('F j, Y, g:i A', strtotime($e['at'])), 0]];
        return [];
    };
    $rows = [[["PF SUMMARY {$b['code']}", 1]], $signed('PREPARED BY', 'sent for approval'), $signed('APPROVED BY', 'approved'), [], $head(['PF', 'AMOUNT', 'PAID', 'PENDING', 'FAILED', 'NOT PAID YET', 'BALANCE'])];
    $total = [];
    foreach ($depts as $name => $s) {
        $rows[] = [[(string) $name, 0], $num(array_sum($s)), ...array_map(fn($k) => $num($s[$k] ?? 0), array_keys($state)), $num(array_sum($s) - ($s['paid'] ?? 0))];
        foreach ($s as $k => $v) $total[$k] = ($total[$k] ?? 0) + $v;
    }
    $rows[] = [['TOTAL', 1], $num(array_sum($total)), ...array_map(fn($k) => $num($total[$k] ?? 0), array_keys($state)), $num(array_sum($total) - ($total['paid'] ?? 0))];
    array_push($rows, [], $head(['PF', 'DOCTOR', 'AMOUNT', 'STATUS', 'LOCAL REF. NO.', 'DATE', 'DESTINATION BANK', 'DESTINATION ACCOUNT NO.', 'BANK STATUS']));
    foreach ($lines as $l) $rows[] = [[$l['department'], 0], [$l['doctor'], 0], $num($l['net']), [$state[$l['pay_state']], 0], [$l['pay_ref'], 0], [$l['bank_date'], 0], [$bank[$l['doctor_id']]['bank'], 0], [$bank[$l['doctor_id']]['account_no'], 0], [$l['bank_status'], 0]];
    return write_xlsx('SUMMARY', $rows, [24, 34, 16, 16, 20, 16, 34, 24, 34]);
}

function send_summary(array $user, int $id): never
{
    $b = find_batch($id, ['approved']);
    send_file(build_summary(batch_details($b, $user)), "PF_SUMMARY_{$b['code']}.xlsx");
}
