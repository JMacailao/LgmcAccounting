# Quick Accounts

Pays doctors' professional fees (PF): **Start → Import APV → Auto Compute → Generate SB Excel → Approval**.

Native PHP: no framework, no Composer, no database to set up.

## Just try it

Open `quick-accounts-test.html` in a browser. It needs no PHP, database or sign-in; data stays in that browser.
Use it for testing with made-up data, not for real payments. It is built from `public/` and `demo/local.js` by `php demo/build.php`.

## Run it with XAMPP

1. Install XAMPP with PHP 8.1 or later.
2. Copy this folder to `htdocs/quick-accounts`.
3. In `php.ini`, make sure `extension=zip` and `extension=pdo_sqlite` have no `;` in front. Restart Apache.
4. Open http://localhost/quick-accounts/ and create the administrator account. Add preparers and approvers in Settings.

Without XAMPP, using PHP on its own:

```bash
php -S localhost:3000 -t public
```

## Before real use

- **Security Bank layout:** the starting columns are a placeholder. Match them to the bank's template in
  Settings, then test one file with the bank.
- **Tax rates:** enter each doctor's rate as confirmed by your accountant. Tax is taken on the full gross PF; VAT is not separated.
- **Protect the records:** everything is in `data/`. On Apache the included `.htaccess` files keep it private. On any other web
  server, publish only the `public/` folder. The `QA_DATA` environment variable moves the records elsewhere.
- **Use HTTPS** if other computers connect; otherwise passwords and bank details cross the network unencrypted.
- **Backups:** stop Apache and copy the `data/` folder regularly.

Try it with the made-up files in `samples/`: import `doctors.csv` under Doctors, then the APV files.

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
