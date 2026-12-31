<?php
declare(strict_types=1);

// Reads and writes simple .xlsx files with PHP's own zip and XML extensions.

function need_zip(): void
{
    if (!class_exists('ZipArchive')) throw new UserError('PHP’s zip extension is off, so Excel files can’t be used. Turn on extension=zip in php.ini and restart the web server.', 500);
}

function xlsx_dom(ZipArchive $zip, string $name): ?DOMDocument
{
    $xml = $zip->getFromName($name);
    if ($xml === false) return null;
    $dom = new DOMDocument();
    if (stripos($xml, '<!DOCTYPE') !== false || !@$dom->loadXML($xml, LIBXML_NONET | LIBXML_COMPACT)) throw new UserError('This Excel file can’t be opened. Save it again in Excel and retry.');
    return $dom;
}

/** Text of a string item, leaving out phonetic guides. */
function xlsx_text(DOMElement $el): string
{
    $s = '';
    foreach ($el->getElementsByTagNameNS('*', 't') as $t) if ($t->parentNode->localName !== 'rPh') $s .= $t->textContent;
    return $s;
}

/** Every visible sheet with data, as name => rows; $rows[i] is spreadsheet row i + 1. */
function read_xlsx(string $bytes): array
{
    need_zip();
    $tmp = tempnam(sys_get_temp_dir(), 'qa');
    $zip = new ZipArchive();
    try {
        file_put_contents($tmp, $bytes);
        $bad = new UserError('This Excel file can’t be opened. Save it again in Excel and retry.');
        if ($zip->open($tmp, ZipArchive::RDONLY) !== true) throw $bad;
        $size = 0;
        for ($i = 0; $i < $zip->numFiles; $i++) $size += $zip->statIndex($i)['size'];
        if ($size > 100 * 1024 * 1024) throw new UserError('This workbook is too large to read. Split it into smaller files.');
        $book = xlsx_dom($zip, 'xl/workbook.xml') ?? throw $bad;
        $rels = [];
        foreach ((xlsx_dom($zip, 'xl/_rels/workbook.xml.rels') ?? throw $bad)->getElementsByTagNameNS('*', 'Relationship') as $r) {
            $t = $r->getAttribute('Target');
            $rels[$r->getAttribute('Id')] = $t !== '' && $t[0] === '/' ? substr($t, 1) : "xl/$t";
        }
        $strings = [];
        if ($d = xlsx_dom($zip, 'xl/sharedStrings.xml')) foreach ($d->getElementsByTagNameNS('*', 'si') as $si) $strings[] = xlsx_text($si);
        $pr = $book->getElementsByTagNameNS('*', 'workbookPr')->item(0);
        $epoch = $pr && in_array($pr->getAttribute('date1904'), ['1', 'true'], true) ? 24107 : 25569;
        $kinds = xlsx_styles($zip);
        $sheets = [];
        foreach ($book->getElementsByTagNameNS('*', 'sheet') as $s) {
            if (!in_array($s->getAttribute('state'), ['', 'visible'], true)) continue;
            $id = '';
            foreach ($s->attributes as $a) if ($a->localName === 'id' && $a->prefix !== null && $a->prefix !== '') $id = $a->value;
            $xml = isset($rels[$id]) ? $zip->getFromName($rels[$id]) : false;
            if ($xml === false) continue;
            $rows = xlsx_rows($xml, $strings, $kinds, $epoch);
            if ($rows) $sheets[trim($s->getAttribute('name'))] = $rows;
        }
        if ($sheets) return $sheets;
        throw new UserError('This workbook has no rows.');
    } finally {
        if ($zip->filename) $zip->close();
        @unlink($tmp);
    }
}

/** For each cell style: 'date', 'percent' or ''. */
function xlsx_styles(ZipArchive $zip): array
{
    $d = xlsx_dom($zip, 'xl/styles.xml');
    if (!$d) return [];
    $custom = $kinds = [];
    foreach ($d->getElementsByTagNameNS('*', 'numFmt') as $f) $custom[(int) $f->getAttribute('numFmtId')] = $f->getAttribute('formatCode');
    $xfs = $d->getElementsByTagNameNS('*', 'cellXfs')->item(0);
    foreach ($xfs ? $xfs->getElementsByTagNameNS('*', 'xf') : [] as $xf) {
        $id = (int) $xf->getAttribute('numFmtId');
        $code = preg_replace('/"[^"]*"|\\\\.|\[(?!h|m|s)[^\]]*\]|_./i', '', $custom[$id] ?? '');
        $kinds[] = match (true) {
            in_array($id, [9, 10], true) || str_contains($code, '%') => 'percent',
            ($id >= 14 && $id <= 17) || $id === 22 || ($id >= 27 && $id <= 36) || ($id >= 50 && $id <= 58) || preg_match('/[yd]/i', $code) === 1 => 'date',
            default => '',
        };
    }
    return $kinds;
}

function xlsx_rows(string $xml, array $strings, array $kinds, int $epoch): array
{
    if (stripos(substr($xml, 0, 2000), '<!DOCTYPE') !== false) throw new UserError('This Excel file can’t be opened. Save it again in Excel and retry.');
    $rows = [];
    $n = 0;
    $x = new XMLReader();
    $x->XML($xml, null, LIBXML_NONET | LIBXML_COMPACT);
    while (@$x->read()) {
        if ($x->nodeType !== XMLReader::ELEMENT || $x->localName !== 'row') continue;
        $n = (int) ($x->getAttribute('r') ?: $n + 1);
        if ($n > 20000) throw new UserError('This sheet has more than 20,000 rows. Split it into smaller files.');
        $row = [];
        $col = -1;
        $node = $x->expand(new DOMDocument());
        if (!$node) throw new UserError('This Excel file is damaged. Save it again in Excel and retry.');
        foreach ($node->childNodes as $c) {
            if ($c->localName !== 'c') continue;
            $col++;
            if (preg_match('/^([A-Z]{1,3})\d+$/', $c->getAttribute('r'), $m)) {
                $col = 0;
                foreach (str_split($m[1]) as $ch) $col = $col * 26 + ord($ch) - 64;
                $col--;
            }
            $v = xlsx_cell($c, $strings, $kinds, $epoch);
            if ($v !== '') $row[$col] = $v;
        }
        if ($row) {
            for ($i = 0, $last = max(array_keys($row)); $i < $last; $i++) $row[$i] ??= '';
            ksort($row);
            $rows[$n - 1] = $row;
        }
    }
    if (libxml_get_last_error() && libxml_get_last_error()->level === LIBXML_ERR_FATAL) throw new UserError('This Excel file is damaged. Save it again in Excel and retry.');
    if (!$rows) return [];
    for ($i = 0, $last = max(array_keys($rows)); $i < $last; $i++) $rows[$i] ??= [];
    ksort($rows);
    return $rows;
}

function xlsx_cell(DOMElement $c, array $strings, array $kinds, int $epoch): string|int|float
{
    $v = null;
    $formula = false;
    foreach ($c->childNodes as $k) {
        if ($k->localName === 'v') $v = $k->textContent;
        elseif ($k->localName === 'f') $formula = true;
        elseif ($k->localName === 'is') return trim(xlsx_text($k));
    }
    $type = $c->getAttribute('t');
    if ($type === 'e') return '#ERROR';
    if ($v === null || $v === '') return $formula && $type !== 'str' ? '#ERROR' : ''; // a formula with no saved result
    if ($type === 's') return trim($strings[(int) $v] ?? '#ERROR');
    if ($type === 'str' || $type === 'b') return trim($v);
    if ($type === 'd') return substr($v, 0, 10);
    if (!is_numeric($v)) return '#ERROR';
    $num = (float) $v;
    $kind = $kinds[(int) $c->getAttribute('s')] ?? '';
    if ($kind === 'date') return $num > 0 && $num < 2958466 ? gmdate('Y-m-d', ((int) floor($num) - $epoch) * 86400) : '#ERROR';
    if ($kind === 'percent') return round($num * 100, 2) . '%'; // 0.1 shown as 10%
    return floor($num) === $num && abs($num) < 1e15 ? (int) $num : $num;
}

/**
 * One-sheet workbook. Each cell is [value, style]; styles: 0 text, 1 bold, 2 bold red, 3 amount (value is a decimal string).
 */
function write_xlsx(string $sheet, array $rows, array $widths): string
{
    need_zip();
    $e = fn(string $s): string => htmlspecialchars(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $s), ENT_XML1 | ENT_QUOTES, 'UTF-8');
    $strings = [];
    $data = $cols = '';
    $count = 0;
    foreach ($rows as $r => $cells) {
        $data .= '<row r="' . ($r + 1) . '">';
        foreach ($cells as $c => [$value, $style]) {
            if ($value === '') continue;
            $ref = ($c >= 26 ? chr(64 + intdiv($c, 26)) : '') . chr(65 + $c % 26) . ($r + 1);
            if ($style === 3) $data .= "<c r=\"$ref\" s=\"3\"><v>$value</v></c>";
            else {
                $strings["s$value"] ??= count($strings);
                $count++;
                $data .= "<c r=\"$ref\" s=\"$style\" t=\"s\"><v>{$strings["s$value"]}</v></c>";
            }
        }
        $data .= '</row>';
    }
    foreach ($widths as $i => $w) $cols .= '<col min="' . ($i + 1) . '" max="' . ($i + 1) . "\" width=\"$w\" customWidth=\"1\"/>";
    $head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' . "\n";
    $main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    $rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    $pkg = 'http://schemas.openxmlformats.org/package/2006';
    $ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    $si = '';
    foreach ($strings as $s => $_) $si .= '<si><t xml:space="preserve">' . $e(substr((string) $s, 1)) . '</t></si>';
    $files = [
        '[Content_Types].xml' => "<Types xmlns=\"$pkg/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"$ct.sheet.main+xml\"/><Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"$ct.worksheet+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"$ct.styles+xml\"/><Override PartName=\"/xl/sharedStrings.xml\" ContentType=\"$ct.sharedStrings+xml\"/></Types>",
        '_rels/.rels' => "<Relationships xmlns=\"$pkg/relationships\"><Relationship Id=\"rId1\" Type=\"$rel/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>",
        'xl/workbook.xml' => "<workbook $main xmlns:r=\"$rel\"><sheets><sheet name=\"{$e($sheet)}\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>",
        'xl/_rels/workbook.xml.rels' => "<Relationships xmlns=\"$pkg/relationships\"><Relationship Id=\"rId1\" Type=\"$rel/worksheet\" Target=\"worksheets/sheet1.xml\"/><Relationship Id=\"rId2\" Type=\"$rel/styles\" Target=\"styles.xml\"/><Relationship Id=\"rId3\" Type=\"$rel/sharedStrings\" Target=\"sharedStrings.xml\"/></Relationships>",
        'xl/styles.xml' => "<styleSheet $main><fonts count=\"3\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"11\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"11\"/><color rgb=\"FFC00000\"/><name val=\"Calibri\"/></font></fonts><fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills><borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"4\"><xf numFmtId=\"49\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/><xf numFmtId=\"0\" fontId=\"1\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyFont=\"1\"/><xf numFmtId=\"0\" fontId=\"2\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyFont=\"1\"/><xf numFmtId=\"2\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/></cellXfs><cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>",
        'xl/sharedStrings.xml' => "<sst $main count=\"$count\" uniqueCount=\"" . count($strings) . "\">$si</sst>",
        'xl/worksheets/sheet1.xml' => "<worksheet $main><cols>$cols</cols><sheetData>$data</sheetData></worksheet>",
    ];
    $tmp = tempnam(sys_get_temp_dir(), 'qa');
    try {
        $zip = new ZipArchive();
        if ($zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) throw new RuntimeException('Cannot write a temporary file');
        foreach ($files as $name => $xml) $zip->addFromString($name, $head . $xml);
        if (!$zip->close()) throw new RuntimeException('Cannot write a temporary file');
        return file_get_contents($tmp);
    } finally {
        @unlink($tmp);
    }
}
