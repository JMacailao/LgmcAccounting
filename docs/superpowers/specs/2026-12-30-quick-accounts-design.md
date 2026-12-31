# Quick Accounts: design

**Intent.** Hospital accounting staff pay doctors' professional fees (PF) without retyping
departmental APVs, computing tax by hand, or building the bank file manually.

**Flow (from the owner's flowchart).** Start → Import the APV per dept → Auto compute →
Generate SB Excel → Approval. **Changed by the owner on 2026-12-31:** Import APV → Auto compute → Director approval →
pay by hand in Security Bank → import the bank's result → Summary. The sidebar follows this order.

**Decided by the owner:** the flow and its order, a side navigation bar, Apple's Human Interface
Guidelines as the look. The SB Excel is now only an optional list to pay from.

## Rules
- Tax = gross PF × the doctor's own rate, rounded half-up to the centavo. Net = gross − tax − deductions.
- Monthly PF summary amounts are already after tax (confirmed 2026-12-31): no tax is deducted and no rate is needed.
- Every doctor needs a destination bank; payments to other banks need a Destination bank column in the bank file.
  Money is stored as whole centavos. No rate is assumed: a doctor without one blocks generation.
- The same APV number for the same doctor can't be imported twice, whichever department it comes from.
- A file is re-read and re-checked on the server when it is imported; only rows without problems are saved.
- Generating freezes amounts and bank details. The batch is then locked.
- The file is marked NOT APPROVED (name and first row) until the batch is approved.
- Anyone who imported, edited or generated a batch cannot approve it, administrators included.
- An approver can return a batch with a reason; it can then be edited and generated again.
- Bank results match approved batches by account and exact amount, never by name alone. Unclear ones are listed, not guessed.
- A second payment for the same lines is reported as a possible double payment.
- Accounts from the payment tracker are suggested only when every line agrees.
- The app does not send money.

## Approaches considered
**Native PHP is the owner's decision** (it replaced a first version on Node.js): no framework, no Composer packages.
1. **PHP with a SQLite file (chosen).** Runs in XAMPP or on PHP hosting with no database to create; data stays on the
   hospital's own machine. SQLite is our call; the queries are plain PDO.
2. **PHP with MySQL.** Familiar in phpMyAdmin, but needs a database, user and password set up first.
3. **Hosted database.** Reachable anywhere, but puts bank details with a third party.

The screens are plain HTML, CSS and JavaScript that call `public/api.php`.

## Open
- Security Bank's official template has not been supplied. The column order and headings are editable in
  Settings; the starting layout is a placeholder.
- No sample APV was supplied. Columns are guessed from headings and can be matched by hand at import.
- Tax rates, and whether VAT should be excluded from the tax base, need the accountant's confirmation.
