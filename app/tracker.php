<?php
declare(strict_types=1);

// Reads doctors' banks and accounts out of the proof-of-payment tracker (one tab per month).
// An account is only suggested when every line agrees; anything else is left for a person to choose.

const TRACKER_FIELDS = [
    'name' => ['label' => 'Name', 'required' => true, 'names' => ['name', 'batch no', 'batch name']],
    'account_no' => ['label' => 'Destination Account No.', 'required' => true, 'names' => ['destination account no', 'destination account number']],
    'bank' => ['label' => 'Destination Bank', 'required' => true, 'names' => ['destination bank']],
    'status' => ['label' => 'Status', 'required' => true, 'names' => ['status']],
    'date' => ['label' => 'Date Created', 'required' => false, 'names' => ['date created', 'date']],
];

/** Name key that also ignores credentials after the name, such as RMT or RRT. */
function person_key(string $name): string
{
    return name_key(preg_replace('/(?:[\s,.]+(?:MD|M\.\s?D|RN|RMT|RM|RRT|RXT|RT|NA|PTRP|OTRP|RPM|RPSY|DPDS|O\.?D))+[\s.]*$/iu', '', without_role($name)));
}
/** "Cruz Ana P" and "Cruz Ana Perez": every word of the shorter name is in the longer, or is its initial. */
function same_person(string $a, string $b): bool
{
    if ($a === $b) return true;
    [$a, $b] = [explode(' ', $a), explode(' ', $b)];
    if (count($a) > count($b)) [$a, $b] = [$b, $a];
    $full = 0;
    foreach ($a as $i => $w) {
        $at = array_search($w, $b, true);
        if ($at === false) continue;
        unset($a[$i], $b[$at]);
        $full += strlen($w) > 1;
    }
    foreach ($a as $w) {
        $at = false;
        foreach ($b as $i => $x) if ($w[0] === $x[0] && min(strlen($w), strlen($x)) === 1) { $at = $i; break; }
        if ($at === false) return false;
        unset($b[$at]);
    }
    return $full >= 2;
}
/** The number without padding, for comparing only. */
function bare_account(string $n): string { return ltrim($n, '0'); }

/** @return ?array{lines: array, unnamed: int} null when the file isn't a tracker */
function read_tracker(array $sheets): ?array
{
    $lines = [];
    $unnamed = 0;
    $found = false;
    foreach ($sheets as $rows) {
        $m = match_columns($rows, TRACKER_FIELDS);
        if ($m['missing']) continue;
        $found = true;
        for ($i = $m['headerRow'] + 1; $i < count($rows); $i++) {
            $at = fn(string $f) => isset($m['map'][$f]) ? $rows[$i][$m['map'][$f]] ?? '' : '';
            if (is_float($at('account_no'))) continue; // Excel has rounded it
            $account = preg_replace('/[\s\'’-]/u', '', (string) $at('account_no'));
            $bank = strtoupper(trim(preg_replace('/\s+/', ' ', (string) $at('bank'))));
            if (!preg_match('/^\d{6,30}$/D', $account) || strlen(bare_account($account)) < 6 || $bank === '') continue;
            $name = without_role((string) $at('name'));
            $key = person_key($name);
            if ($key === '') { $unnamed++; continue; }
            $lines[] = ['name' => $name, 'key' => $key, 'account_no' => $account, 'bank' => $bank, 'status' => trim((string) $at('status')), 'date' => to_date($at('date')) ?: ''];
        }
    }
    return $found ? ['lines' => $lines, 'unnamed' => $unnamed] : null;
}

/** Compare the tracker with the Doctors list. Changes nothing. */
function review_tracker(array $sheets, array $doctors): array
{
    $t = read_tracker($sheets);
    if (!$t) return ['tracker' => false];
    $people = $users = [];
    foreach ($t['lines'] as $l) {
        $people[$l['key']][] = $l;
        $users[bare_account($l['account_no'])][$l['key']] ??= $l['name'];
    }
    foreach ($doctors as $d) if ($d['account_no'] !== '') $users[bare_account($d['account_no'])][person_key($d['name'])] ??= $d['name'];

    $look = function (string $key) use ($people, $users): array {
        // Other spellings of this person count too, when they were paid to the same account.
        $keys = [$key => true];
        foreach ($people[$key] as $l) foreach ($users[bare_account($l['account_no'])] as $k => $_) if (isset($people[$k]) && same_person((string) $key, (string) $k)) $keys[$k] = true;
        $options = [];
        foreach (array_keys($keys) as $k) foreach ($people[$k] as $l) {
            $o = &$options[bare_account($l['account_no']) . '|' . $l['bank']];
            $o ??= ['bank' => $l['bank'], 'paid' => 0, 'last' => '', 'status' => '', 'forms' => []];
            $o['forms'][$l['account_no']] = ($o['forms'][$l['account_no']] ?? 0) + 1;
            if (preg_match('/processed/i', $l['status'])) $o['paid']++;
            if ($l['date'] >= $o['last']) { $o['last'] = $l['date']; $o['status'] = $l['status']; }
            unset($o);
        }
        $reasons = count($options) > 1 ? [count($options) . ' different accounts'] : [];
        $out = [];
        foreach ($options as $o) {
            arsort($o['forms']);
            $account = (string) array_key_first($o['forms']);
            $others = [];
            foreach ($users[bare_account($account)] as $k => $name) if (!same_person((string) $key, (string) $k)) $others[] = $name;
            if ($others) $reasons[] = 'Account ending ' . substr($account, -4) . ' is also used by ' . implode(', ', array_slice($others, 0, 3)) . (count($others) > 3 ? ' and ' . (count($others) - 3) . ' more' : '');
            if (preg_match('/invalid|blocked/i', $o['status'])) $reasons[] = 'Last payment to the account ending ' . substr($account, -4) . ' failed: ' . $o['status'];
            elseif (!$o['paid']) $reasons[] = 'No completed payment to the account ending ' . substr($account, -4);
            $out[] = ['account_no' => $account, 'bank' => $o['bank'], 'paid' => $o['paid'], 'last' => $o['last']];
        }
        usort($out, fn($a, $b) => [$b['paid'], $b['last']] <=> [$a['paid'], $a['last']]);
        return ['reasons' => $reasons, 'options' => $out];
    };

    $r = ['tracker' => true, 'lines' => count($t['lines']), 'unnamed' => $t['unnamed'], 'items' => [], 'on_file' => 0, 'missing' => []];
    $listed = [];
    foreach ($doctors as $d) {
        $key = person_key($d['name']);
        $listed[$key] = true;
        if ($d['account_no'] !== '' && $d['bank'] !== '' && !isset($people[$key])) { $r['on_file']++; continue; }
        $spelled = [];
        if (!isset($people[$key])) {
            foreach ($people as $k => $l) if (same_person($key, (string) $k)) $spelled[$k] = $l[0]['name'];
            if (!$spelled) { $r['missing'][] = $d['name']; continue; }
        }
        $found = $spelled ? ['reasons' => ['The tracker has a similar name: ' . implode('; ', $spelled)], 'options' => []] : $look($key);
        foreach ($spelled as $k => $_) {
            $x = $look((string) $k);
            foreach ($x['options'] as $o) if (!in_array($o, $found['options'], true)) $found['options'][] = $o;
            $found['reasons'] = array_values(array_unique([...$found['reasons'], ...$x['reasons']]));
        }
        $item = ['name' => $d['name'], 'new' => false] + $found;
        if ($d['account_no'] !== '') {
            $match = array_values(array_filter($found['options'], fn($o) => bare_account($o['account_no']) === bare_account($d['account_no'])));
            if (!$match) { $r['items'][] = ['state' => 'differs', 'account_no' => $d['account_no'], 'bank' => $d['bank']] + $item; continue; }
            if ($d['bank'] !== '') { $r['on_file']++; continue; }
            // Only the bank is missing. Keep the number exactly as it is on file.
            $item['options'] = array_map(fn($o) => ['account_no' => $d['account_no']] + $o, $match);
        }
        $r['items'][] = ['state' => $item['reasons'] ? 'check' : 'ready'] + $item;
    }
    $new = [];
    foreach ($people as $key => $l) {
        $key = (string) $key;
        foreach ($listed as $k => $_) if (same_person($key, (string) $k)) continue 2;
        $new[$key] = end($l)['name'];
    }
    // One person spelled two ways is added once, under the fuller name.
    uksort($new, fn($a, $b) => strlen((string) $b) <=> strlen((string) $a));
    $kept = [];
    foreach ($new as $key => $name) {
        $key = (string) $key;
        foreach ($kept as $k) if (same_person($key, $k) && array_filter($people[$key], fn($l) => isset($users[bare_account($l['account_no'])][$k]))) continue 2;
        $kept[] = $key;
        $x = $look($key);
        $r['items'][] = ['state' => $x['reasons'] ? 'check' : 'ready', 'name' => $name, 'new' => true] + $x;
    }
    usort($r['items'], fn($a, $b) => strcasecmp($a['name'], $b['name']));
    return $r;
}

/** Save the accounts a person has reviewed. Fills blanks only. */
function save_accounts(array $user, array $body): array
{
    $items = $body['items'] ?? null;
    if (!is_array($items) || !$items || count($items) > 1000) throw new UserError('There are no accounts to fill in.');
    return transaction(function () use ($user, $items) {
        $r = ['added' => 0, 'updated' => 0, 'existing' => 0];
        foreach ($items as $i) {
            if (!is_array($i)) throw new UserError('The request couldn’t be read. Try again.');
            $d = doctor_input(['name' => $i['name'] ?? '', 'account_no' => $i['account_no'] ?? '', 'bank' => $i['bank'] ?? '']);
            if ($d['account_no'] === '' || $d['bank'] === '') throw new UserError("{$d['name']} needs both a bank and an account number.");
            if ($old = row('SELECT * FROM doctors WHERE name_key=?', $d['name_key'])) $r[fill_blanks($user, $old, $d) ? 'updated' : 'existing']++;
            else { add_doctor($user, $d); $r['added']++; }
        }
        return $r;
    });
}
