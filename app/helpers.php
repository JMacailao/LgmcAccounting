<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Manila');

/** A problem the person can fix; its message is shown to them. */
class UserError extends Exception
{
    public function __construct(string $message, public int $status = 400) { parent::__construct($message); }
}

// Money is always whole centavos; rates are basis points (5% = 500).

/** Peso amount to centavos, or null when it isn't a plain non-negative amount. */
function to_centavos(mixed $v): ?int
{
    if (is_int($v) || is_float($v)) {
        return $v >= 0 && $v < 1e12 ? (int) round(round($v * 100, 4)) : null;
    }
    $s = preg_replace('/₱|PHP|\s/iu', '', (string) $v);
    if (!preg_match('/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/D', $s)) return null;
    [$pesos, $cents] = explode('.', str_replace(',', '', $s)) + [1 => ''];
    if (strlen(ltrim($pesos, '0')) > 12) return null;
    return (int) $pesos * 100 + (int) str_pad($cents, 2, '0');
}

/** "10" or "7.5%" to basis points. */
function to_basis_points(mixed $v): ?int
{
    $s = preg_replace('/\s*%$/', '', trim((string) $v));
    if (!preg_match('/^\d{1,3}(\.\d{1,2})?$/D', $s)) return null;
    $bp = (int) round((float) $s * 100);
    return $bp <= 10000 ? $bp : null;
}

/** @return array{tax:int, net:int} Tax is rounded half-up to the centavo. */
function compute_pf(int $gross, int $rateBp, int $deductions = 0): array
{
    $tax = intdiv($gross * $rateBp + 5000, 10000);
    return ['tax' => $tax, 'net' => $gross - $tax - $deductions];
}

function pesos(int $centavos): string
{
    return ($centavos < 0 ? '-' : '') . intdiv(abs($centavos), 100) . '.' . str_pad((string) (abs($centavos) % 100), 2, '0', STR_PAD_LEFT);
}

const ROLE = '/\b(M\.?\s?D\.?|R\.?\s?N\.?)(?:\s*[-–]\s*([\p{L} ]+)|\s+(attending|surgeon|clinical))$/iu';

/** "Cruz, Ana, MD - Surgeon" is a role on one bill, not part of the name. */
function without_role(string $name): string
{
    return trim(preg_replace(ROLE, '$1', trim($name)));
}
/** That role, such as "Surgeon", or ''. */
function role_of(string $name): string
{
    return preg_match(ROLE, trim($name), $m) ? ucfirst(strtolower(trim($m[3] ?? $m[2]))) : '';
}
/** The name without MD or RN, for the bank. */
function without_title(string $name): string
{
    return trim(preg_replace('/[\s,]+(M\.?\s?D\.?|R\.?\s?N\.?)$/iu', '', without_role($name)));
}

/** "Dr. María Santos, MD" and "SANTOS, MARIA" are the same person. */
function name_key(string $name): string
{
    $s = strtr(without_role($name), [
        'á' => 'A', 'à' => 'A', 'â' => 'A', 'ä' => 'A', 'ã' => 'A', 'Á' => 'A', 'À' => 'A', 'Â' => 'A', 'Ä' => 'A', 'Ã' => 'A',
        'é' => 'E', 'è' => 'E', 'ê' => 'E', 'ë' => 'E', 'É' => 'E', 'È' => 'E', 'Ê' => 'E', 'Ë' => 'E',
        'í' => 'I', 'ì' => 'I', 'î' => 'I', 'ï' => 'I', 'Í' => 'I', 'Ì' => 'I', 'Î' => 'I', 'Ï' => 'I',
        'ó' => 'O', 'ò' => 'O', 'ô' => 'O', 'ö' => 'O', 'õ' => 'O', 'Ó' => 'O', 'Ò' => 'O', 'Ô' => 'O', 'Ö' => 'O', 'Õ' => 'O',
        'ú' => 'U', 'ù' => 'U', 'û' => 'U', 'ü' => 'U', 'Ú' => 'U', 'Ù' => 'U', 'Û' => 'U', 'Ü' => 'U',
        'ñ' => 'N', 'Ñ' => 'N', 'ç' => 'C', 'Ç' => 'C',
    ]);
    $s = preg_replace('/\p{Mn}+/u', '', $s);
    $s = preg_replace('/\bM\.\s?D\b\.?/', ' ', strtoupper($s));
    $words = preg_split('/[^A-Z0-9]+/', $s, -1, PREG_SPLIT_NO_EMPTY);
    $words = array_diff($words, ['DR', 'DRA', 'MD', 'RN']);
    sort($words, SORT_STRING);
    return implode(' ', $words);
}

/** ISO dates pass through; text dates are read month first. '' for blank, null if unreadable. */
function to_date(mixed $v): ?string
{
    $s = trim((string) $v);
    if ($s === '') return '';
    if (preg_match('/^(\d{4})-(\d{1,2})-(\d{1,2})$/D', $s, $m)) [, $y, $mo, $d] = $m;
    elseif (preg_match('~^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$~D', $s, $m)) [, $mo, $d, $y] = $m;
    else return null;
    return checkdate((int) $mo, (int) $d, (int) $y) ? sprintf('%04d-%02d-%02d', $y, $mo, $d) : null;
}

/** Trimmed text input with a length limit. */
function text_input(mixed $v, string $label, int $max = 120, bool $required = false): string
{
    $s = is_scalar($v) ? trim((string) $v) : '';
    if ($required && $s === '') throw new UserError("$label is required.");
    if (iconv_strlen($s, 'UTF-8') > $max) throw new UserError("$label is too long.");
    return $s;
}
