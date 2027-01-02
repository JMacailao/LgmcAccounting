<?php
// Rebuild the one-file test version after changing the screens or demo/local.js: php demo/build.php
if (PHP_SAPI !== 'cli') exit;
$root = dirname(__DIR__);
$read = fn(string $f): string => file_get_contents("$root/$f");
$icon = 'data:image/svg+xml;base64,' . base64_encode($read('public/icon.svg'));
$samples = [];
foreach (['doctors.csv', 'apv-cash-pf.csv', 'apv-radiology.csv', 'apv-surgery.csv'] as $f) $samples[$f] = $read("samples/$f");
foreach (['pf-summary.xlsx', 'payment-tracker.xlsx'] as $f) $samples[$f] = base64_encode($read("samples/$f"));
$local = str_replace('/*SAMPLES*/{}', json_encode($samples, JSON_HEX_TAG | JSON_UNESCAPED_UNICODE), $read('demo/local.js'), $n);
if ($n !== 1) exit("Sample marker missing\n");
// The page's viewer can force light or dark, so repeat each palette for that.
$css = $read('public/app.css');
foreach (['inter', 'newsreader', 'ibm-plex-mono'] as $font) {
    $file = "fonts/$font.woff2";
    $css = str_replace($file, 'data:font/woff2;base64,' . base64_encode($read("public/$file")), $css);
}
preg_match('/^:root \{(.*?)^\}/ms', $css, $light);
preg_match('/prefers-color-scheme: dark\) \{\s*:root \{(.*?)\}/s', $css, $dark);
$css .= "\n:root[data-theme=light] { color-scheme: light;{$light[1]}}\n:root[data-theme=dark] { color-scheme: dark;{$dark[1]}}\n";
$app = str_replace('icon.svg', $icon, $read('public/app.js'));
foreach ([$local, $app] as $js) if (stripos($js, '</script') !== false) exit("Scripts can't contain a closing script tag\n");
file_put_contents("$root/quick-accounts-test.html", <<<HTML
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Quick Accounts</title>
<meta name="claude:search" content="Test version of an accounting app for paying doctors' professional fees. A person imports department APV files, sees tax and net pay computed, gets the director's approval, imports the bank's result and sees a summary. Side navigation bar, tables and forms in a clean macOS style. Uses made-up sample data kept in the browser.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="$icon">
<!-- Built by demo/build.php. Change public/ or demo/local.js instead of this file. -->
<style>
$css</style>
</head>
<body>
<div id="root"></div>
<dialog id="sheet" aria-labelledby="sheet-title"></dialog>
<div id="toast" role="status" aria-live="polite"></div>
<script>
$local</script>
<script type="module">
$app</script>
</body>
</html>

HTML);
echo "Built quick-accounts-test.html\n";
