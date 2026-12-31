<?php
declare(strict_types=1);
// Run with: php tests/run.php
if (PHP_SAPI !== 'cli') exit;
foreach (['helpers', 'xlsx', 'import', 'bankfile'] as $f) require __DIR__ . "/../app/$f.php";

$checks = 0;
function same(mixed $want, mixed $got, string $what = ''): void
{
    global $checks;
    $checks++;
    if ($want !== $got) { fwrite(STDERR, "FAIL $what\n  expected " . json_encode($want) . "\n  got      " . json_encode($got) . "\n" . (new Exception())->getTraceAsString() . "\n"); exit(1); }
}

// Money, names, dates
same(123450, to_centavos('₱ 1,234.50'));
same(29, to_centavos(0.29)); same(100500, to_centavos(1.005 * 1000)); same(500, to_centavos(5));
foreach (['', 'abc', '-5', '1,23', '1.234', '(500)', "5\n5x", -1, NAN] as $bad) same(null, to_centavos($bad), 'bad amount');
same(['tax' => 73333, 'net' => 660000], compute_pf(733333, 1000));
same(['tax' => 101, 'net' => 899], compute_pf(1005, 1000, 5));
same(750, to_basis_points('7.5%')); same(null, to_basis_points('101')); same('0.05', pesos(5));
same(name_key('SANTOS, MARIA'), name_key('Dr. María Santos, M.D.'));
same(name_key('PENA, JOSE'), name_key('Jose Peña'));
same(false, name_key('Maria L. Santos') === name_key('Maria Santos'));
same('2026-02-03', to_date('2/3/2026')); same(null, to_date('2/30/2026'));
same([['a', 'b'], ['x, "y"', '2']], parse_csv("a,b\r\n\"x, \"\"y\"\"\",2"));
same([['Peña']], parse_csv("Pe\xF1a"));

same(name_key('Reyes, Antonio, MD'), name_key('Reyes, Antonio, MD- Attending'));
same('Cruz, Ana, MD', without_role('Cruz, Ana, MD - Surgeon ')); same('Cruz, Ana Jr', without_title('Cruz, Ana Jr, MD'));
same('Clinical', role_of('Lim, Nadia, MD CLINICAL')); same('Surgeon', role_of('Lim, N, MD-Surgeon ')); same('', role_of('Lim, N, MD'));
same('Madla-Ramos, Ana, MD', without_role('Madla-Ramos, Ana, MD'));

// The hospital's Cash Professional Fees report: headings sit beside their data
$cash = read_rows(file_get_contents(__DIR__ . '/../samples/apv-cash-pf.csv'), 'c.csv');
$m = match_columns($cash, APV_FIELDS);
same(['apv_no' => 3, 'apv_date' => 1, 'doctor' => 7, 'gross' => 9, 'particulars' => 5, 'paid' => 11, 'balance' => 13], $m['map']);
$items = parse_apvs($cash, $m);
same([[], [], [], [], [], ['Already paid in full'], []], array_column($items, 'problems'));
same([250000, 400000, 150000], [$items[6]['gross'], $items[6]['billed'], $items[6]['paid']]);
$one = fn(string $paid, string $bal) => parse_apvs($r = parse_csv("APV No,Doctor,PF,Paid,Balance\n1,A,100,$paid,$bal"), match_columns($r, APV_FIELDS))[0]['problems'];
same([], $one('40', '60')); same(['Balance doesn’t match PF less paid'], $one('40', '50')); same(['Paid amount isn’t valid'], $one('140', '')); same(['Paid amount isn’t valid'], $one('x', ''));
same(['9001', '2026-12-01', 'SAMPLE, PATIENT ONE'], [$items[0]['apv_no'], $items[0]['apv_date'], $items[0]['particulars']]);
same(5220640, report_total($cash, $m)); same(5220640, array_sum(array_column($items, 'billed')));

// Excel reading: titles, formulas, dates, percentages, gaps, prefixed XML
$ns = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
$tmp = tempnam(sys_get_temp_dir(), 'qa');
$z = new ZipArchive(); $z->open($tmp, ZipArchive::OVERWRITE);
$z->addFromString('xl/workbook.xml', "<x:workbook $ns><x:sheets><x:sheet name=\"h\" sheetId=\"1\" state=\"hidden\" r:id=\"a\"/><x:sheet name=\"s\" sheetId=\"2\" r:id=\"b\"/></x:sheets></x:workbook>");
$z->addFromString('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="b" Target="/xl/worksheets/s.xml"/></Relationships>');
$z->addFromString('xl/styles.xml', "<x:styleSheet $ns><x:numFmts><x:numFmt numFmtId=\"170\" formatCode=\"[Red]#,##0.00&quot;day&quot;\"/></x:numFmts><x:cellXfs><x:xf numFmtId=\"0\"/><x:xf numFmtId=\"14\"/><x:xf numFmtId=\"9\"/><x:xf numFmtId=\"170\"/></x:cellXfs></x:styleSheet>");
$z->addFromString('xl/worksheets/s.xml', "<x:worksheet $ns><x:sheetData><x:row r=\"3\"><x:c r=\"A3\" t=\"inlineStr\"><x:is><x:t>APV No.</x:t></x:is></x:c><x:c r=\"C3\" s=\"1\"><x:v>46027</x:v></x:c><x:c r=\"D3\" s=\"2\"><x:v>0.1</x:v></x:c><x:c r=\"E3\"><x:f>1+1</x:f><x:v>2</x:v></x:c><x:c r=\"F3\"><x:f>A1</x:f></x:c><x:c r=\"G3\" s=\"3\"><x:v>7.5</x:v></x:c></x:row></x:sheetData></x:worksheet>");
$z->close();
same([[], [], ['APV No.', '', '2026-01-05', '10%', 2, '#ERROR', 7.5]], read_rows(file_get_contents($tmp), 'a.xlsx'));
unlink($tmp);

// Whole workflow over HTTP
$data = sys_get_temp_dir() . '/qa-test-' . bin2hex(random_bytes(6));
$port = random_int(20000, 40000);
$server = proc_open([PHP_BINARY, '-S', "127.0.0.1:$port", '-t', __DIR__ . '/../public'], [['file', '/dev/null', 'r'], ['file', "$data.log", 'w'], ['file', "$data.log", 'a']], $pipes, null, ['QA_DATA' => $data] + getenv());
register_shutdown_function(function () use ($server, $data) {
    proc_terminate($server);
    array_map('unlink', glob("$data/*") ?: []);
    @rmdir($data); @unlink("$data.log");
});
for ($i = 0; $i < 50 && !@fsockopen('127.0.0.1', $port); $i++) usleep(50000);

$client = function () use ($port) {
    $cookie = '';
    return function (string $method, string $path, array|string|null $body = null, int $status = 200) use (&$cookie, $port) {
        $type = is_string($body) ? 'application/octet-stream' : 'application/json';
        $r = file_get_contents("http://127.0.0.1:$port/api.php$path", false, stream_context_create(['http' => ['method' => $method, 'ignore_errors' => true,
            'header' => "Cookie: $cookie\r\nContent-Type: $type", 'content' => is_array($body) ? json_encode((object) $body) : (string) $body]]));
        $head = implode("\n", $http_response_header);
        if (preg_match('/Set-Cookie: (qa_session=\w+)/i', $head, $m)) $cookie = $m[1];
        preg_match('~HTTP/\S+ (\d+)~', $head, $m);
        same($status, (int) $m[1], "$method $path: $r");
        return str_contains($head, 'application/json') ? json_decode($r, true) : [$head, $r];
    };
};
$pw = 'correct-horse-1';
[$admin, $prep, $appr, $anon] = [$client(), $client(), $client(), $client()];
$anon('GET', '/batches', null, 401);
$admin('POST', '/setup', ['name' => 'Admin', 'username' => 'admin', 'password' => '4820571'], 400);
$admin('POST', '/setup', ['name' => 'Admin', 'username' => 'admin', 'password' => $pw]);
$anon('POST', '/setup', ['name' => 'X', 'username' => 'x', 'password' => $pw], 409);
$admin('POST', '/users', ['name' => 'P', 'username' => 'prep', 'role' => 'preparer', 'password' => $pw]);
$admin('POST', '/users', ['name' => 'A', 'username' => 'appr', 'role' => 'approver', 'password' => '48205713']);
for ($i = 0; $i < 5; $i++) $anon('POST', '/login', ['username' => 'nobody', 'password' => 'wrong'], 401);
$anon('POST', '/login', ['username' => 'NOBODY', 'password' => 'wrong'], 429);
$prep('POST', '/login', ['username' => 'prep', 'password' => 'wrong'], 401);
$prep('POST', '/login', ['username' => 'prep', 'password' => $pw]);
$appr('POST', '/login', ['username' => 'appr', 'password' => '48205713']);
$prep('GET', '/users', null, 403);

$file = fn(string $n): string => file_get_contents(__DIR__ . "/../samples/$n");
same(4, $prep('POST', '/doctors/import?filename=d.csv', $file('doctors.csv'))['added']);
same(['added' => 1], $prep('POST', '/doctors/names', ['names' => ['Lim, Nadia, MD', 'Santos, Maria L., MD - Attending', 'Lim, Nadia, MD']]));
$fill = "Doctor,Tax Rate,Account Number,Destination Bank\n\"Lim, Nadia\",10,0000012345699,GOTYME BANK CORPORATION\n\"Santos, Maria L.\",5,999";
same(['added' => 0, 'updated' => 1, 'existing' => 1, 'problems' => []], $prep('POST', '/doctors/import?filename=d.csv', $fill));
$p = $prep('POST', '/import/preview?filename=r.csv', $file('apv-radiology.csv'));
same([0, 0, 0, 1, 0], array_map(fn($i) => count($i['problems']), $p['items']));
$appr('POST', '/import?filename=r.csv&department=Radiology&expected=4', $file('apv-radiology.csv'), 403);
$prep('POST', '/import?filename=r.csv&department=Radiology&expected=5', $file('apv-radiology.csv'), 409);
$id = $prep('POST', '/import?filename=r.csv&department=Radiology&expected=4', $file('apv-radiology.csv'))['batch'];
$prep('POST', "/import?filename=s.csv&department=Surgery&expected=2&batch=$id", $file('apv-surgery.csv'));
$prep('POST', '/import?filename=s.csv&department=Other&expected=2', $file('apv-surgery.csv'), 400);

$d = $prep('GET', "/batches/$id");
// Lim 900.00; Santos 2,500.00 + 733.33; Reyes 922.53 + 750.00; Cruz 6,000.00
same(['gross' => 13478383, 'tax' => 1180586, 'deductions' => 250000, 'net' => 12047797], $d['totals']);
$prep('GET', "/batches/$id/file", null, 409);
$prep('POST', "/batches/$id/generate", ['pay_date' => '2026-12-31', 'revision' => 0], 409);
$prep('POST', "/batches/$id/generate", ['pay_date' => '2026-12-31', 'revision' => $d['revision']]);
$prep('PATCH', "/apvs/{$d['apvs'][0]['id']}", ['deductions' => '1'], 409);
$prep('POST', "/batches/$id/approve", ['revision' => $d['revision'] + 1], 403);

$d = $appr('GET', "/batches/$id");
$appr('POST', "/batches/$id/return", ['revision' => $d['revision']], 400);
$appr('POST', "/batches/$id/return", ['revision' => $d['revision'], 'reason' => 'Check Cruz']);
$admin('PATCH', "/apvs/{$d['apvs'][0]['id']}", ['deductions' => '2100']); // so the administrator can no longer approve
$d = $prep('GET', "/batches/$id");
$prep('POST', "/batches/$id/generate", ['pay_date' => '2026-12-31', 'revision' => $d['revision']]);
// Later bank detail changes must not alter the locked batch.
$santos = array_values(array_filter($prep('GET', '/doctors'), fn($x) => str_starts_with($x['name'], 'Santos')))[0];
$prep('PUT', "/doctors/{$santos['id']}", ['rate' => '5', 'account_no' => '999'] + $santos);
$d = $appr('GET', "/batches/$id");
$admin('POST', "/batches/$id/approve", ['revision' => $d['revision']], 403);
[$head, $xlsx] = $prep('GET', "/batches/$id/file");
same(true, str_contains($head, 'NOT-APPROVED_'));
same('NOT APPROVED. DO NOT UPLOAD TO THE BANK', read_rows($xlsx, 'f.xlsx')[0][0]);
$appr('POST', "/batches/$id/approve", ['revision' => $d['revision']]);
[$head, $xlsx] = $prep('GET', "/batches/$id/file");
same(false, str_contains($head, 'NOT-APPROVED'));
$out = read_rows($xlsx, 'f.xlsx');
same(['Account Number', 'Account Name', 'Destination Bank', 'Amount', 'Reference'], $out[0]);
same('0000012345678', $out[4][0]);
same(12047797 - 10000, array_sum(array_map(fn($r) => to_centavos($r[3]), array_slice($out, 1))));
same($d['totals']['net'], 12047797 - 10000);
$prep('DELETE', "/batches/$id", null, 409);
// Monthly summary: every department at once, no second tax deduction
$sum = $file('pf-summary.xlsx');
$prep('POST', '/doctors/names', ['names' => ['Dizon, Carla, RN']]);
$p = $prep('POST', '/import/preview?filename=s.xlsx', $sum);
same(['CASH', 'LABORATORY'], array_column($p['tabs'], 'name'));
same([], $p['skipped']); same([1421000, 598552], array_column($p['tabs'], 'sum')); same([1421000, 598551], array_column($p['tabs'], 'total')); same(2019551, $p['report_total']);
same([[], [], [], [], [], []], array_column($p['items'], 'problems'));
same(['PF CASH NOVEMBER 2026', 'PF CASH NOVEMBER 2026 (Attending)'], [$p['items'][0]['apv_no'], $p['items'][1]['apv_no']]);
$id2 = $prep('POST', '/import?filename=s.xlsx&expected=6', $sum)['batch'];
$d = $prep('GET', "/batches/$id2");
same(['gross' => 2019552, 'tax' => 0, 'deductions' => 0, 'net' => 2019552], $d['totals']);
same([['No bank account number', 'No bank']], [array_column($d['problems'], 'problem')]);
$prep('POST', '/import?filename=s.xlsx&expected=6', $sum, 400);
$diz = array_values(array_filter($prep('GET', '/doctors'), fn($x) => str_starts_with($x['name'], 'Dizon')))[0];
$prep('PUT', "/doctors/{$diz['id']}", ['account_no' => '123', 'bank' => 'BDO UNIBANK, INC.'] + $diz);
$old = $admin('GET', '/settings')['layout'];
$admin('PUT', '/settings/layout', ['columns' => array_values(array_filter($old['columns'], fn($c) => $c['field'] !== 'bank'))] + $old);
$rev = fn() => $prep('GET', "/batches/$id2")['revision'];
$prep('POST', "/batches/$id2/generate", ['pay_date' => '2026-12-31', 'revision' => $rev()], 400);
$admin('PUT', '/settings/layout', $old);
$prep('POST', "/batches/$id2/generate", ['pay_date' => '2026-12-31', 'revision' => $rev()]);
same('BDO UNIBANK, INC.', read_rows($prep('GET', "/batches/$id2/file")[1], 'f.xlsx')[2][2]);

// Turning someone off ends their session.
$people = array_column($admin('GET', '/users'), 'id', 'username');
$admin('PATCH', "/users/{$people['prep']}", ['active' => false]);
$prep('GET', '/batches', null, 401);
echo "All $checks checks passed.\n";
