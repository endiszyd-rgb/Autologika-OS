# RV-CLM-01: independent review of PR #98, d58ae7a2300e6d0502e356d0e7c03c06df960975

The scripts use only synthetic data and mocked transport / isolated PGlite. Copy `sql-repro.mjs` and `finance-repro.mjs` into the repository root at the reviewed commit, install dependencies, and run `node sql-repro.mjs` and `node finance-repro.mjs`. No project credentials required. Output on the reviewed commit:

```
R-SIGNATURE {"before":1,"after":0,"status":"DRAFT","unchangedHash":true,"verifyHash":true}
R-PHOTO-OFFLINE {"snapshotHash":"original-hash","metadataHash":"different-hash","storagePath":"00000000-0000-4000-8000-000000000001/c1/f1-replacement.jpg","accepted":true}
R-FINANCE-CONCURRENT {"orderPayments":2,"orderAmount":1400,"claimPayments":1,"claimAmount":700,"bothPostsAccepted":true}
```

VAT-only repro: `M.claimMoney({claim:{injured_vat:'FULL'},estimates:[],invoices:[{payer:'INSURER',net:1000,vat:230,gross:1230,vat_rate:23}],order:{total:1230,cost:800},payments:[]})` returns profit 430, margin 35 instead of 200 and 20% if the entire order is represented by that invoice and net cost is 800. Regression requirements are in agent-status.json and STATE.md. These reports do not indicate that production data was affected; they are synthetic reproductions.
