<?php
declare(strict_types=1);

const SESSION_SECONDS = 12 * 3600;

function hash_password(mixed $pw): string
{
    if (!is_string($pw) || strlen($pw) < 10) throw new UserError('Use a password of at least 10 characters.');
    if (strlen($pw) > 72) throw new UserError('Use a password of 72 characters or fewer.');
    return password_hash($pw, PASSWORD_BCRYPT, ['cost' => 11]);
}

function send_cookie(string $value, int $expires): void
{
    setcookie('qa_session', $value, ['expires' => $expires, 'path' => rtrim(dirname($_SERVER['SCRIPT_NAME']), '/\\') . '/', 'httponly' => true, 'samesite' => 'Strict',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || getenv('QA_HTTPS') === '1']);
}
function session_token(): string { return hash('sha256', is_string($_COOKIE['qa_session'] ?? null) ? $_COOKIE['qa_session'] : ''); }

function start_session(int $userId): void
{
    $token = bin2hex(random_bytes(32));
    q('DELETE FROM sessions WHERE expires < ?', time());
    q('INSERT INTO sessions VALUES (?,?,?)', hash('sha256', $token), $userId, time() + SESSION_SECONDS);
    send_cookie($token, time() + SESSION_SECONDS);
}
function current_user(): ?array
{
    return row('SELECT u.id,u.name,u.username,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1', session_token(), time());
}
function needs_setup(): bool { return !row('SELECT 1 FROM users LIMIT 1'); }

function set_up(array $b): array
{
    $name = text_input($b['name'] ?? '', 'Name', required: true);
    $username = text_input($b['username'] ?? '', 'Username', 40, true);
    $password = hash_password($b['password'] ?? null);
    start_session(transaction(function () use ($name, $username, $password) {
        if (!needs_setup()) throw new UserError('Quick Accounts is already set up. Sign in instead.', 409);
        q("INSERT INTO users (username,name,role,password) VALUES (?,?,'admin',?)", $username, $name, $password);
        return (int) db()->lastInsertId();
    }));
    return [];
}

function sign_in(array $b): array
{
    $username = text_input($b['username'] ?? '', 'Username', 40);
    // Count the attempt before checking it, so parallel guesses can't slip past the limit.
    transaction(function () use ($username) {
        q('DELETE FROM attempts WHERE until < ?', time());
        if ((row('SELECT count FROM attempts WHERE username=?', $username)['count'] ?? 0) >= 5) throw new UserError('Too many attempts. Wait 5 minutes, then try again.', 429);
        q('INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(username) DO UPDATE SET count=count+1, until=excluded.until', $username, time() + 300);
    });
    $user = row('SELECT * FROM users WHERE username=? AND active=1', $username);
    // Check against something even for unknown names, so timing doesn't reveal who exists.
    $ok = password_verify(is_string($b['password'] ?? null) ? $b['password'] : '', $user['password'] ?? '$2y$11$abcdefghijklmnopqrstuuWcJ6vK0bXg1mZr5cQ0mYv8d1Yw7n3bS');
    if (!$user || !$ok) throw new UserError('The username or password is incorrect.', 401);
    q('DELETE FROM attempts WHERE username=?', $username);
    start_session($user['id']);
    return [];
}

function allow(array $user, string ...$roles): void
{
    if (!in_array($user['role'], $roles, true)) throw new UserError('Your account can’t do this. Ask an administrator.', 403);
}
