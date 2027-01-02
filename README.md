# Quick Accounts

Pays doctors' professional fees (PF): **Start → Import APV → Auto Compute → Director Approval → Security Bank → Summary**.
Payments are made by hand in Security Bank; the app never sends money.

Native PHP: no framework, no Composer, no database to set up.

## Just try it

Open `quick-accounts-test.html` in a browser. It needs no PHP, database or sign-in; data stays in that browser.
Use it for testing with made-up data, not for real payments. It is built from `public/` and `demo/local.js` by `php demo/build.php`.

## Run it with XAMPP

1. Install XAMPP with PHP 8.1 or later.
2. Copy this folder to `htdocs/quick-accounts`.
3. In `php.ini`, make sure `extension=zip` and `extension=pdo_sqlite` have no `;` in front. Restart Apache.
4. Open http://localhost/quick-accounts/ and create the administrator account. Add preparers and the director in Settings.

Without XAMPP, using PHP on its own:

```bash
php -S localhost:3000 -t public
```

## Before real use

- **Security Bank result:** the headings were taken from the payment tracker (Local Ref. No., Amount, Destination Account No.,
  Date Created, Status). Check the first real file from the bank closely.
- **Tax rates:** enter each doctor's rate as confirmed by your accountant. Tax is taken on the full gross PF; VAT is not separated.
- **Protect the records:** everything is in `data/`. On Apache the included `.htaccess` files keep it private. On any other web
  server, publish only the `public/` folder. The `QA_DATA` environment variable moves the records elsewhere.
- **Use HTTPS** if other computers connect; otherwise passwords and bank details cross the network unencrypted.
- **Backups:** stop Apache and copy the `data/` folder regularly.

Try it with the made-up files in `samples/`: import `doctors.csv` under Doctors, then the APV files.

## Approval

The director signs in and presses Approve. The batch is stamped with that person's name and the server's date and time, which can't be
typed or changed. The stamp shows on the Director Approval and Summary pages and in the Summary Excel file. Whoever prepared a batch
can't approve it.

## Security Bank result

After approval, pay in Security Bank and import its transaction list on the Security Bank page. Each transaction is matched to an
approved batch by account number and exact amount: a doctor's line, department total or full total. Transactions dated before the
approval are ignored. "Processed" counts as paid; invalid, blocked, rejected and disapproved count as failed; anything else is
pending. Import a newer list any time to update them. The Summary page and its Excel file come from this.

## Payment tracker

Import the proof-of-payment tracker on the Doctors page to fill in blank banks and account numbers. An account that several
people use, that changed, or that has no completed payment is left blank until you choose one.

## Monthly PF summary

The PF summary workbook (one tab per department with Payment to, Amount and Remarks) imports in one go. Its amounts are
already after tax, so no tax is deducted. Don't also import the detailed reports for the same month: the two can't be
matched to each other, so doctors would be paid twice. Importing the same summary again is blocked.

## APV files

The Cash Professional Fees report (`FMS_ADHOC_PrintCashPF.xlsx`) can be imported as it is. Each document number and doctor
is one APV. Paid Amount means already paid to the doctor: fully paid rows are skipped and partly paid rows pay only the balance, taxed on that balance. Never put real reports in this repository: they name patients.

## Files

| Folder | What's in it |
|---|---|
| `public/` | The pages, styles and `api.php`, which receives every request |
| `app/` | Rules: importing, computing, bank file, approval, sign-in, database |
| `tests/` | `php tests/run.php` checks the rules and the whole workflow |
