<?php
declare(strict_types=1);

const BANK_FIELDS = [
    'account_no' => 'Account number', 'account_name' => 'Account name', 'bank' => 'Destination bank', 'amount' => 'Net amount', 'reference' => 'Batch reference',
    'doctor' => 'Doctor', 'tin' => 'TIN', 'pay_date' => 'Payment date', 'blank' => 'Blank column',
];
// Placeholder until Security Bank's own template is entered in Settings.
const DEFAULT_LAYOUT = ['sheet' => 'Sheet1', 'headings' => true, 'columns' => [
    ['heading' => 'Account Number', 'field' => 'account_no'], ['heading' => 'Account Name', 'field' => 'account_name'],
    ['heading' => 'Destination Bank', 'field' => 'bank'],
    ['heading' => 'Amount', 'field' => 'amount'], ['heading' => 'Reference', 'field' => 'reference'],
]];

function build_bank_file(array $batch, array $payments, array $layout): string
{
    $rows = [];
    if ($batch['status'] !== 'approved') $rows[] = [['NOT APPROVED. DO NOT UPLOAD TO THE BANK', 2]];
    if ($layout['headings']) $rows[] = array_map(fn($c) => [$c['heading'], 1], $layout['columns']);
    foreach ($payments as $p) {
        $values = ['amount' => pesos($p['net']), 'reference' => $batch['code'], 'pay_date' => $batch['pay_date'], 'blank' => ''] + $p;
        $rows[] = array_map(fn($c) => [(string) $values[$c['field']], $c['field'] === 'amount' ? 3 : 0], $layout['columns']);
    }
    return write_xlsx($layout['sheet'], $rows, array_map(fn($c) => in_array($c['field'], ['account_name', 'doctor', 'bank'], true) ? 34 : 20, $layout['columns']));
}
