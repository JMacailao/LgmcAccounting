<?php
declare(strict_types=1);

ini_set('display_errors', '0');
ini_set('memory_limit', '256M');
date_default_timezone_set('Asia/Manila');
foreach (['helpers', 'xlsx', 'import', 'bankfile', 'db', 'auth', 'batches', 'manage', 'tracker', 'bankresult'] as $f) require __DIR__ . "/../app/$f.php";

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
// Warnings become errors, so a half-finished step never saves.
set_error_handler(function (int $level, string $msg, string $file, int $line) {
    if (error_reporting() & $level) throw new ErrorException($msg, 0, $level, $file, $line);
    return true;
});

function body(): array
{
    if (!str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) return [];
    $b = json_decode((string) file_get_contents('php://input', length: 200_000), true);
    return is_array($b) ? $b : throw new UserError('The request couldn’t be read. Try again.');
}
function uploaded_sheets(): array
{
    $max = 5 * 1024 * 1024;
    $sent = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    $bytes = (string) file_get_contents('php://input', length: $max + 1);
    if ($sent > $max || strlen($bytes) > $max) throw new UserError('This file is larger than 5 MB. Split it into smaller files.', 413);
    if ($sent > 0 && $bytes === '') throw new UserError('The web server refused this file. Raise post_max_size in php.ini to at least 8M.', 413);
    return read_sheets($bytes, is_string($_GET['filename'] ?? null) ? $_GET['filename'] : '');
}
function chosen_columns(): array
{
    $c = json_decode(is_string($_GET['columns'] ?? null) ? $_GET['columns'] : '{}', true);
    return is_array($c) ? $c : throw new UserError('The column choices couldn’t be read.');
}

function handle(string $method, string $path): array
{
    $route = "$method $path";
    switch ($route) {
        case 'GET /session': return ['user' => current_user(), 'setup' => needs_setup()];
        case 'POST /setup': return set_up(body());
        case 'POST /login': return sign_in(body());
        case 'POST /logout':
            q('DELETE FROM sessions WHERE token=?', session_token());
            send_cookie('', 1);
            return [];
    }
    $user = current_user() ?? throw new UserError('Your session has ended. Sign in again.', 401);
    $prepare = fn() => allow($user, 'preparer', 'admin');
    $admin = fn() => allow($user, 'admin');
    switch ($route) {
        case 'GET /batches': return list_batches($user);
        case 'GET /departments': return array_column(rows('SELECT name FROM departments ORDER BY name'), 'name');
        case 'POST /import/preview': $prepare(); return review_apvs(uploaded_sheets(), chosen_columns());
        case 'POST /import': $prepare(); return import_apvs($user, uploaded_sheets(), chosen_columns(), array_filter($_GET, 'is_string'));
        case 'GET /doctors': return rows('SELECT id,name,tin,rate_bp,account_no,account_name,bank FROM doctors ORDER BY name COLLATE NOCASE');
        case 'POST /doctors': $prepare(); return save_doctor($user, body());
        case 'POST /doctors/names': $prepare(); return add_names($user, body());
        case 'POST /doctors/import':
            $prepare();
            $sheets = uploaded_sheets();
            if (read_tracker($sheets)) throw new UserError('This is a payment tracker. Review its accounts before saving them.');
            return import_doctors($user, array_values($sheets)[0]);
        case 'POST /doctors/tracker': $prepare(); return review_tracker(uploaded_sheets(), rows('SELECT name,account_no,bank FROM doctors ORDER BY name'));
        case 'POST /doctors/accounts': $prepare(); return save_accounts($user, body());
        case 'POST /bank/preview': $prepare(); return review_results($user, uploaded_sheets());
        case 'POST /bank/import': $prepare(); return import_results($user, uploaded_sheets(), array_filter($_GET, 'is_string'));
        case 'GET /settings': return ['layout' => bank_layout(), 'fields' => BANK_FIELDS];
        case 'PUT /settings/layout': $admin(); return save_layout($user, body());
        case 'GET /users': $admin(); return rows('SELECT id,username,name,role,active FROM users ORDER BY name');
        case 'POST /users': $admin(); return add_user($user, body());
    }
    if (preg_match('~^(\w+) /(batches|apvs|doctors|users)/(\d{1,15})(?:/(\w+))?$~D', $route, $m)) {
        $id = (int) $m[3];
        switch ("$m[1] $m[2] " . ($m[4] ?? '')) {
            case 'GET batches ': return batch_details(find_batch($id), $user);
            case 'GET batches file': send_bank_file($user, $id);
            case 'GET batches summary': send_summary($user, $id);
            case 'DELETE batches ': $prepare(); return delete_batch($user, $id);
            case 'POST batches generate': $prepare(); return generate_batch($user, $id, body());
            case 'POST batches reopen': $prepare(); return reopen_batch($user, $id);
            case 'POST batches approve':
            case 'POST batches return': allow($user, 'approver', 'admin'); return decide_batch($user, $id, $m[4], body());
            case 'PATCH apvs ': $prepare(); return change_apv($user, $id, body());
            case 'DELETE apvs ': $prepare(); return change_apv($user, $id, null);
            case 'PUT doctors ': $prepare(); return save_doctor($user, body(), $id);
            case 'PATCH users ': $admin(); return change_user($user, $id, body());
        }
    }
    throw new UserError('Not found.', 404);
}

try {
    $out = handle($_SERVER['REQUEST_METHOD'], $_SERVER['PATH_INFO'] ?? '/');
} catch (UserError $e) {
    http_response_code($e->status);
    $out = ['error' => $e->getMessage()];
} catch (Throwable $e) {
    error_log((string) $e);
    http_response_code(500);
    $out = ['error' => 'Something went wrong on the server. Nothing was saved. Try again.'];
}
header('Content-Type: application/json; charset=utf-8');
echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
