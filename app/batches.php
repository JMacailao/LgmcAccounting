<?php
declare(strict_types=1);

const OPEN = ['draft', 'returned'];

function log_event(array $user, string $action, ?int $batch = null, ?int $doctor = null, string $detail = ''): void
{
    q('INSERT INTO events (at,user_id,batch_id,doctor_id,action,detail) VALUES (?,?,?,?,?,?)', gmdate('Y-m-d\TH:i:s\Z'), $user['id'], $batch, $doctor, $action, $detail);
}
function bank_layout(): array
{
    $s = row("SELECT value FROM settings WHERE key='layout'");
    return $s ? json_decode($s['value'], true) : DEFAULT_LAYOUT;
}
function find_batch(int $id, ?array $statuses = null): array
{
    $b = row('SELECT * FROM batches WHERE id=?', $id) ?? throw new UserError('This batch no longer exists.', 404);
    if ($statuses && !in_array($b['status'], $statuses, true)) throw new UserError('This batch is ' . ($b['status'] === 'generated' ? 'waiting for approval' : $b['status']) . ', so it can’t be changed this way.', 409);
    return $b;
}
function touch_batch(int $id): void { q('UPDATE batches SET revision=revision+1 WHERE id=?', $id); }

/** Preparing the batch, or changing one of its doctors since it began, rules a person out as approver. */
function contributed(array $batch, array $user): bool
{
    return (bool) row("SELECT 1 FROM events WHERE user_id=? AND (
        (batch_id=? AND action IN ('created','imported','edited','generated','sent for approval'))
        OR (at>=? AND doctor_id IN (SELECT doctor_id FROM apvs WHERE batch_id=?)))", $user['id'], $batch['id'], $batch['created_at'], $batch['id']);
}

function batch_details(array $batch, array $user): array
{
    $id = $batch['id'];
    $apvs = rows("SELECT a.*, d.name department, dr.name doctor, dr.rate_bp, COALESCE(r.state,'') pay_state, COALESCE(r.ref,'') pay_ref, COALESCE(r.date,'') bank_date, COALESCE(r.status,'') bank_status
        FROM apvs a LEFT JOIN bank_results r ON r.id=a.result_id JOIN departments d ON d.id=a.department_id
        JOIN doctors dr ON dr.id=a.doctor_id WHERE a.batch_id=? ORDER BY dr.name COLLATE NOCASE, a.apv_date, a.apv_no", $id);
    $frozen = !in_array($batch['status'], OPEN, true);
    $pay = [];
    if ($frozen) $pay = array_column(rows('SELECT * FROM payments WHERE batch_id=?', $id), null, 'doctor_id');
    else foreach (rows('SELECT * FROM doctors WHERE id IN (SELECT doctor_id FROM apvs WHERE batch_id=?)', $id) as $d) {
        $pay[$d['id']] = ['doctor_id' => $d['id'], 'doctor' => $d['name'], 'tin' => $d['tin'], 'account_no' => $d['account_no'], 'account_name' => $d['account_name'] ?: without_title($d['name']),
            'bank' => $d['bank'], 'needs_rate' => false, 'rate_bp' => $d['rate_bp'], 'gross' => 0, 'tax' => 0, 'deductions' => 0, 'net' => 0];
    }
    foreach ($apvs as &$a) {
        $p = &$pay[$a['doctor_id']];
        $a['rate_bp'] = $p['rate_bp'];
        $a['doctor'] = $p['doctor'];
        // Some reports give amounts that are already after tax.
        $rate = $a['taxed'] ? 0 : $p['rate_bp'];
        if (!$a['taxed']) $p['needs_rate'] = true;
        $c = $rate === null ? ['tax' => null, 'net' => null] : compute_pf($a['gross'], $rate, $a['deductions']);
        $a += $c;
        if (!$frozen) {
            $p['gross'] += $a['gross'];
            $p['deductions'] += $a['deductions'];
            $p['tax'] = $c['tax'] === null || $p['tax'] === null ? null : $p['tax'] + $c['tax'];
            $p['net'] = $c['net'] === null || $p['net'] === null ? null : $p['net'] + $c['net'];
        }
        unset($p);
    }
    unset($a);
    $pay = array_values($pay);
    usort($pay, fn($x, $y) => strcasecmp($x['doctor'], $y['doctor']));
    $problems = [];
    $totals = ['gross' => 0, 'tax' => 0, 'deductions' => 0, 'net' => 0];
    foreach ($pay as $p) {
        // One unknown amount makes the total unknown, not smaller.
        foreach ($totals as $k => $t) $totals[$k] = $t === null || $p[$k] === null ? null : $t + $p[$k];
        if ($frozen) continue;
        $say = function (string $problem) use (&$problems, $p) { $problems[] = ['doctor_id' => $p['doctor_id'], 'doctor' => $p['doctor'], 'problem' => $problem]; };
        if ($p['needs_rate'] && $p['rate_bp'] === null) $say('No tax rate');
        if ($p['account_no'] === '') $say('No bank account number');
        if ($p['bank'] === '') $say('No bank');
        if ($p['net'] !== null && $p['net'] <= 0) $say('Nothing left to pay after deductions');
    }
    $bank = ['paid' => 0, 'pending' => 0, 'failed' => 0, 'unpaid' => 0];
    if ($batch['status'] === 'approved') foreach ($apvs as $a) $bank[$a['pay_state'] ?: 'unpaid'] += $a['net'];
    $contributed = contributed($batch, $user);
    return array_merge($batch, [
        'layout' => $batch['layout'] ? json_decode($batch['layout'], true) : bank_layout(),
        'apvs' => $apvs, 'payments' => $pay, 'problems' => $problems, 'totals' => $totals, 'bank' => $bank,
        // Paid, but its lines have since been paid under another reference.
        'doubles' => rows("SELECT r.ref, r.amount, p.doctor FROM bank_results r JOIN payments p ON p.batch_id=r.batch_id AND p.doctor_id=r.doctor_id
            WHERE r.batch_id=? AND r.state='paid' AND NOT EXISTS (SELECT 1 FROM apvs WHERE result_id=r.id)", $id),
        'events' => rows('SELECT e.at,e.action,e.detail,u.name user FROM events e JOIN users u ON u.id=e.user_id WHERE batch_id=? ORDER BY e.id DESC', $id),
        'can_approve' => $batch['status'] === 'generated' && $user['role'] !== 'preparer' && !$contributed, 'contributed' => $contributed,
    ]);
}

function list_batches(array $user): array
{
    return array_map(function ($b) use ($user) {
        $d = batch_details($b, $user);
        return ['id' => $b['id'], 'code' => $b['code'], 'status' => $b['status'], 'pay_date' => $b['pay_date'], 'apvs' => count($d['apvs']), 'doctors' => count($d['payments']),
            'departments' => array_values(array_unique(array_column($d['apvs'], 'department'))), 'totals' => $d['totals'], 'bank' => $d['bank'], 'problems' => count($d['problems'])];
    }, rows('SELECT * FROM batches ORDER BY id DESC LIMIT 200'));
}

function change_apv(array $user, int $id, ?array $body): array
{
    $new = null;
    if ($body !== null) {
        $raw = $body['deductions'] ?? null;
        $new = $raw === '' ? 0 : (is_scalar($raw) ? to_centavos($raw) : null);
        if ($new === null) throw new UserError('Enter deductions as an amount, such as 1,500.00.');
    }
    transaction(function () use ($user, $id, $new) {
        $a = row('SELECT * FROM apvs WHERE id=?', $id) ?? throw new UserError('This APV is no longer in the batch.', 404);
        find_batch($a['batch_id'], OPEN);
        if ($new === null) q('DELETE FROM apvs WHERE id=?', $id); else q('UPDATE apvs SET deductions=? WHERE id=?', $new, $id);
        log_event($user, 'edited', $a['batch_id'], null, $new === null ? "Removed APV {$a['apv_no']}" : "APV {$a['apv_no']}: deductions " . pesos($a['deductions']) . ' to ' . pesos($new));
        touch_batch($a['batch_id']);
    });
    return [];
}

function delete_batch(array $user, int $id): array
{
    transaction(function () use ($user, $id) {
        $b = find_batch($id, OPEN);
        q('DELETE FROM batches WHERE id=?', $id);
        log_event($user, 'deleted', $id, null, $b['code']);
    });
    return [];
}

function generate_batch(array $user, int $id, array $body): array
{
    $date = date('Y-m-d');
    transaction(function () use ($user, $id, $body, $date) {
        $b = find_batch($id, OPEN);
        if (($body['revision'] ?? null) !== $b['revision']) throw new UserError('This batch changed while you were viewing it. Check the updated amounts, then try again.', 409);
        $d = batch_details($b, $user);
        if (!$d['payments']) throw new UserError('Import at least one APV first.');
        if ($d['problems']) throw new UserError("{$d['problems'][0]['doctor']}: " . lcfirst($d['problems'][0]['problem']) . '. Fix every problem before sending for approval.');
        if (!in_array('bank', array_column(bank_layout()['columns'], 'field'), true) && array_filter($d['payments'], fn($p) => stripos($p['bank'], 'security bank') === false)) throw new UserError('Some doctors are paid through other banks, but the payment list has no Destination bank column. An administrator can add it in Settings.');
        q('DELETE FROM payments WHERE batch_id=?', $id);
        foreach ($d['payments'] as $p) q('INSERT INTO payments (batch_id,doctor_id,doctor,tin,account_no,account_name,rate_bp,gross,tax,deductions,net,bank) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', $id, $p['doctor_id'], $p['doctor'], $p['tin'], $p['account_no'], $p['account_name'], $p['rate_bp'] ?? 0, $p['gross'], $p['tax'], $p['deductions'], $p['net'], $p['bank']);
        q("UPDATE batches SET status='generated', pay_date=?, layout=?, return_reason='' WHERE id=?", $date, json_encode(bank_layout(), JSON_THROW_ON_ERROR), $id);
        touch_batch($id);
        log_event($user, 'sent for approval', $id, null, 'Net ' . pesos($d['totals']['net']));
    });
    return [];
}

function reopen_batch(array $user, int $id): array
{
    transaction(function () use ($user, $id) {
        find_batch($id, ['generated']);
        q("UPDATE batches SET status='draft' WHERE id=?", $id);
        touch_batch($id);
        log_event($user, 'reopened', $id);
    });
    return [];
}

function decide_batch(array $user, int $id, string $decision, array $body): array
{
    transaction(function () use ($user, $id, $decision, $body) {
        $b = find_batch($id, ['generated']);
        if (($body['revision'] ?? null) !== $b['revision']) throw new UserError('This batch changed while you were viewing it. Review it again.', 409);
        if ($decision === 'return') {
            $reason = text_input($body['reason'] ?? '', 'A reason', 500, true);
            q("UPDATE batches SET status='returned', return_reason=? WHERE id=?", $reason, $id);
            log_event($user, 'returned', $id, null, $reason);
        } else {
            if (contributed($b, $user)) throw new UserError('You helped prepare this batch, so someone else needs to approve it.', 403);
            q("UPDATE batches SET status='approved' WHERE id=?", $id);
            log_event($user, 'approved', $id);
        }
        touch_batch($id);
    });
    return [];
}

function send_file(string $file, string $name): never
{
    header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    header("Content-Disposition: attachment; filename=\"$name\"");
    header('Content-Length: ' . strlen($file));
    echo $file;
    exit;
}
function send_bank_file(array $user, int $id): never
{
    $b = find_batch($id, ['generated', 'approved']);
    $approved = $b['status'] === 'approved';
    $file = build_bank_file($b, rows('SELECT * FROM payments WHERE batch_id=? ORDER BY doctor COLLATE NOCASE', $id), json_decode($b['layout'], true));
    log_event($user, 'downloaded', $id, null, $approved ? 'Approved file' : 'Unapproved copy');
    send_file($file, ($approved ? '' : 'NOT-APPROVED_') . "SB_{$b['code']}.xlsx");
}

// ---- import ----

function review_apvs(array $sheets, array $columns): array
{
    $rows = array_values($sheets)[0];
    $summary = count($sheets) > 1 ? parse_summary($sheets) : null;
    $m = $m0 = match_columns($rows, APV_FIELDS, $columns);
    if ($summary) $m = $m0 = ['missing' => []] + $m;
    $items = $summary['items'] ?? ($m['missing'] ? [] : parse_apvs($rows, $m));
    $doctors = array_column(rows('SELECT id,name,name_key FROM doctors'), null, 'name_key');
    $seen = [];
    foreach ($items as &$it) {
        $d = $doctors[name_key($it['doctor'])] ?? null;
        if (!$d) {
            if ($it['doctor'] !== '') { $it['problems'][] = 'Doctor isn’t in the list'; $it['unknown'] = true; $it['doctor'] = without_role($it['doctor']); }
            continue;
        }
        $it['doctor_id'] = $d['id'];
        $it['doctor'] = $d['name'];
        if ($it['apv_no'] === '') continue;
        $key = strtolower($it['apv_no']) . '|' . $d['id'];
        $prior = row('SELECT b.code FROM apvs a JOIN batches b ON b.id=a.batch_id WHERE a.apv_no=? AND a.doctor_id=?', $it['apv_no'], $d['id']);
        if ($prior) $it['problems'][] = "Already in {$prior['code']}";
        elseif (isset($seen[$key])) $it['problems'][] = "Same APV as row {$seen[$key]}";
        else $seen[$key] = $it['row'];
    }
    unset($it);
    $m['map'] = (object) $m['map'];
    $fields = [];
    foreach (APV_FIELDS as $k => $f) $fields[] = ['key' => $k, 'label' => $f['label'], 'required' => $f['required']];
    return $m + ['fields' => $fields, 'items' => $items, 'tabs' => $summary['tabs'] ?? null, 'skipped' => $summary['skipped'] ?? [], 'report_total' => $summary ? $summary['report_total'] : report_total($rows, $m0)];
}

function plural_departments(int $n): string { return $n . ($n === 1 ? ' department' : ' departments'); }

function import_apvs(array $user, array $sheets, array $columns, array $query): array
{
    $department = text_input($query['department'] ?? '', 'Department', 80);
    $filename = text_input($query['filename'] ?? '', 'File name', 250);
    return transaction(function () use ($user, $sheets, $columns, $query, $department, $filename) {
        $review = review_apvs($sheets, $columns);
        if (!$review['tabs'] && $department === '') throw new UserError('Department is required.');
        $ready = array_filter($review['items'], fn($i) => !$i['problems']);
        $n = count($ready);
        if (!$n) throw new UserError('No rows are ready to import.');
        if ((string) $n !== ($query['expected'] ?? '')) throw new UserError('Some rows changed since you reviewed them. Review the file again.', 409);
        $depts = [];
        foreach ($ready as $i) {
            $name = $i['department'] ?? $department;
            if (isset($depts[$name])) continue;
            q('INSERT OR IGNORE INTO departments (name) VALUES (?)', $name);
            $depts[$name] = row('SELECT id FROM departments WHERE name=?', $name)['id'];
        }
        if (($query['batch'] ?? '') !== '') $id = find_batch((int) $query['batch'], OPEN)['id'];
        else {
            q('INSERT INTO batches (code,created_at) VALUES (?,?)', bin2hex(random_bytes(8)), gmdate('Y-m-d\TH:i:s\Z'));
            $id = (int) db()->lastInsertId();
            q('UPDATE batches SET code=? WHERE id=?', sprintf('PF-%s-%04d', date('Y'), $id), $id);
            log_event($user, 'created', $id);
        }
        foreach ($ready as $i) q('INSERT INTO apvs (batch_id,department_id,doctor_id,apv_no,apv_date,particulars,gross,deductions,taxed) VALUES (?,?,?,?,?,?,?,?,?)',
            $id, $depts[$i['department'] ?? $department], $i['doctor_id'], $i['apv_no'], $i['apv_date'], $i['particulars'], $i['gross'], $i['deductions'], $i['taxed'] ?? 0);
        log_event($user, 'imported', $id, null, "$n from " . ($review['tabs'] ? plural_departments(count($depts)) : $department) . " ($filename)");
        touch_batch($id);
        return ['batch' => $id, 'imported' => $n];
    });
}
