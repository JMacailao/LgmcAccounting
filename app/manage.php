<?php
declare(strict_types=1);

// ---- doctors ----

function doctor_input(array $b): array
{
    $name = text_input($b['name'] ?? '', 'Name', required: true);
    $key = name_key($name);
    if ($key === '') throw new UserError('Enter the doctor’s name.');
    $rate = trim((string) ($b['rate'] ?? ''));
    $bp = $rate === '' ? null : to_basis_points($rate);
    if ($rate !== '' && $bp === null) throw new UserError('Enter the tax rate as a percentage, such as 10.');
    $account = preg_replace('/[\s-]/', '', (string) ($b['account_no'] ?? ''));
    if (!preg_match('/^\d{0,30}$/D', $account)) throw new UserError('The account number can only contain digits.');
    return ['name' => $name, 'name_key' => $key, 'tin' => text_input($b['tin'] ?? '', 'TIN', 30), 'rate_bp' => $bp, 'account_no' => $account, 'account_name' => text_input($b['account_name'] ?? '', 'Account name'), 'bank' => text_input($b['bank'] ?? '', 'Bank')];
}

function save_doctor(array $user, array $body, int $id = 0): array
{
    $d = doctor_input($body);
    transaction(function () use ($user, $d, $id) {
        if (row('SELECT 1 FROM doctors WHERE name_key=? AND id<>?', $d['name_key'], $id)) throw new UserError("{$d['name']} is already in the list.", 409);
        if (!$id) { add_doctor($user, $d); return; }
        $old = row('SELECT * FROM doctors WHERE id=?', $id) ?? throw new UserError('This doctor no longer exists.', 404);
        $changes = [];
        foreach ($d as $k => $v) if ($k !== 'name_key' && $old[$k] !== $v) $changes[] = "$k: {$old[$k]} to $v";
        if (!$changes) return;
        q('UPDATE doctors SET name=?,name_key=?,tin=?,rate_bp=?,account_no=?,account_name=?,bank=? WHERE id=?', ...[...array_values($d), $id]);
        log_event($user, 'doctor changed', null, $id, implode('; ', $changes));
        touch_open_batches($id);
    });
    return [];
}
/** Fill in only what is missing, so a list can never replace a bank account already on file. */
function fill_blanks(array $user, array $old, array $new): bool
{
    $changed = [];
    // A bank on file without an account number means nothing, so the two are filled in together.
    if ($old['account_no'] === '' && $new['account_no'] !== '' && $new['bank'] !== '') $old['bank'] = '';
    foreach (['tin', 'rate_bp', 'account_no', 'account_name', 'bank'] as $k) {
        // A bank belongs with its account: never pair a new bank with an account already on file under another number.
        if ($k === 'bank' && $new['account_no'] !== $old['account_no']) continue;
        if (($old[$k] === null || $old[$k] === '') && $new[$k] !== null && $new[$k] !== '') { $old[$k] = $new[$k]; $changed[] = "$k: $new[$k]"; }
    }
    if (!$changed) return false;
    q('UPDATE doctors SET tin=?,rate_bp=?,account_no=?,account_name=?,bank=? WHERE id=?', $old['tin'], $old['rate_bp'], $old['account_no'], $old['account_name'], $old['bank'], $old['id']);
    log_event($user, 'doctor changed', null, $old['id'], implode('; ', $changed));
    touch_open_batches($old['id']);
    return true;
}
function touch_open_batches(int $doctor): void
{
    foreach (rows("SELECT DISTINCT b.id FROM batches b JOIN apvs a ON a.batch_id=b.id WHERE a.doctor_id=? AND b.status IN ('draft','returned')", $doctor) as $b) touch_batch($b['id']);
}
function add_doctor(array $user, array $d): void
{
    q('INSERT INTO doctors (name,name_key,tin,rate_bp,account_no,account_name,bank) VALUES (?,?,?,?,?,?,?)', ...array_values($d));
    log_event($user, 'doctor added', null, (int) db()->lastInsertId(), $d['name']);
}

/** Add names found in an APV file. Tax rates and accounts are filled in afterwards. */
function add_names(array $user, array $body): array
{
    $names = $body['names'] ?? null;
    if (!is_array($names) || count($names) > 1000) throw new UserError('There are no names to add.');
    return transaction(function () use ($user, $names) {
        $n = 0;
        foreach ($names as $name) {
            $d = doctor_input(['name' => $name]);
            if (row('SELECT 1 FROM doctors WHERE name_key=?', $d['name_key'])) continue;
            add_doctor($user, $d);
            $n++;
        }
        return ['added' => $n];
    });
}

function import_doctors(array $user, array $rows): array
{
    $m = match_columns($rows, DOCTOR_FIELDS);
    if ($m['missing']) throw new UserError('No Doctor column was found. Use the headings Doctor, TIN, Tax Rate, Account Number, Account Name and Destination Bank.');
    return transaction(function () use ($user, $rows, $m) {
        $r = ['added' => 0, 'updated' => 0, 'existing' => 0, 'problems' => []];
        for ($i = $m['headerRow'] + 1; $i < count($rows); $i++) {
            $v = array_map(fn($c) => $rows[$i][$c] ?? '', $m['map']);
            if ((string) $v['name'] === '') continue;
            try {
                if (is_float($v['account_no'] ?? '')) throw new UserError('Format the account number column as Text; Excel has rounded it.');
                if (is_float($v['rate'] ?? '') && $v['rate'] < 1) throw new UserError('Write the tax rate as a percentage, such as 10, not 0.10.');
                $d = doctor_input($v);
                if ($old = row('SELECT * FROM doctors WHERE name_key=?', $d['name_key'])) $r[fill_blanks($user, $old, $d) ? 'updated' : 'existing']++;
                else { add_doctor($user, $d); $r['added']++; }
            } catch (UserError $e) { $r['problems'][] = 'Row ' . ($i + 1) . ': ' . $e->getMessage(); }
        }
        return $r;
    });
}

// ---- settings and people ----

function save_layout(array $user, array $b): array
{
    $sheet = text_input($b['sheet'] ?? '', 'Sheet name', 31, true);
    if (preg_match('~[\\\\/*?:\[\]]|^\'|\'$~', $sheet)) throw new UserError('The sheet name contains a character Excel doesn’t allow.');
    $cols = $b['columns'] ?? null;
    if (!is_array($cols) || !$cols || count($cols) > 30) throw new UserError('Add between 1 and 30 columns.');
    $columns = [];
    foreach ($cols as $c) {
        if (!is_array($c) || !is_string($c['field'] ?? null) || !isset(BANK_FIELDS[$c['field']])) throw new UserError('Choose what each column contains.');
        $columns[] = ['heading' => text_input($c['heading'] ?? '', 'Heading', 80), 'field' => $c['field']];
    }
    foreach (['account_no', 'amount'] as $f) if (!in_array($f, array_column($columns, 'field'), true)) throw new UserError('The file needs a column for ' . strtolower(BANK_FIELDS[$f]) . '.');
    q("INSERT INTO settings VALUES ('layout',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", json_encode(['sheet' => $sheet, 'headings' => !empty($b['headings']), 'columns' => $columns], JSON_THROW_ON_ERROR));
    log_event($user, 'bank layout changed');
    return [];
}

function add_user(array $user, array $b): array
{
    $name = text_input($b['name'] ?? '', 'Name', required: true);
    $username = text_input($b['username'] ?? '', 'Username', 40, true);
    $role = $b['role'] ?? '';
    if (!in_array($role, ['preparer', 'approver', 'admin'], true)) throw new UserError('Choose a role.');
    $password = hash_password($b['password'] ?? null);
    transaction(function () use ($user, $name, $username, $role, $password) {
        if (row('SELECT 1 FROM users WHERE username=?', $username)) throw new UserError('That username is taken.', 409);
        q('INSERT INTO users (username,name,role,password) VALUES (?,?,?,?)', $username, $name, $role, $password);
        log_event($user, 'user added', detail: "$username ($role)");
    });
    return [];
}

function change_user(array $user, int $id, array $b): array
{
    $u = row('SELECT username FROM users WHERE id=?', $id) ?? throw new UserError('This person no longer exists.', 404);
    if (isset($b['active']) && $id === $user['id']) throw new UserError('You can’t turn off your own account.');
    $password = isset($b['password']) ? hash_password($b['password']) : null;
    transaction(function () use ($user, $id, $b, $u, $password) {
        if ($password) { q('UPDATE users SET password=? WHERE id=?', $password, $id); log_event($user, 'password reset', detail: $u['username']); }
        if (isset($b['active'])) { q('UPDATE users SET active=? WHERE id=?', $b['active'] ? 1 : 0, $id); log_event($user, $b['active'] ? 'user turned on' : 'user turned off', detail: $u['username']); }
        // Sign the person out everywhere, except the session making this change.
        q('DELETE FROM sessions WHERE user_id=? AND token<>?', $id, session_token());
    });
    return [];
}
