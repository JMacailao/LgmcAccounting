# Quick Accounts

Pays doctors' professional fees (PF): **Start → Import APV → Auto Compute → Generate SB Excel → Approval**.

## Run it

Needs [Node.js](https://nodejs.org) 22.13 or later.

```bash
npm install
```

```bash
npm start
```

Open http://localhost:3000. The first visit creates the administrator account; add preparers and approvers in Settings.

To let other computers on the office network connect:

```bash
QA_HOST=0.0.0.0 npm start
```

Create the administrator account before doing this. Put the server behind HTTPS (and set `QA_HTTPS=1`), because
otherwise passwords and bank details cross the network unencrypted. `PORT` changes the port.

## Before real use

- **Security Bank layout:** the starting columns are a placeholder. Match them to the bank's template in
  Settings, then test one file with the bank.
- **Tax rates:** enter each doctor's rate as confirmed by your accountant. Tax is taken on the full gross PF; VAT is not separated.
- **Backups:** all records are in `data/`. Stop the app and copy that folder regularly. `QA_DATA` changes its location.

Try it with the made-up files in `samples/`: import `doctors.csv` under Doctors, then the APV files.

`npm test` runs the tests. The design is in `docs/superpowers/specs/`.
