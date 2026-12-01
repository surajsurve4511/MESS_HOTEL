# Standalone hotel operations and thermal printing

Updated 31 October 2026 following the owner’s product-scope decision. HospitalityOS provides independently implemented operational tools for hotel, restaurant and mess owners. QloApps integration has been removed from the current source. Hotel discovery and marketplace features are outside the agreed scope. Existing room, stay, guest ordering and food-service folio workflows remain subject to hosted acceptance. Accommodation accounting requires its own implemented and verified requirements.

## Printer selection and supported profile

Target an 80 mm ESC/POS Ethernet printer. The TVS RP 3230 is a budget candidate: the [manufacturer brochure](https://www.tvs-e.in/downloads/thermal-receipt-printers/RP%203230%20Brochure.pdf) lists ESC/POS, USB/Ethernet/serial and 80/58 mm paper support. A [retail listing](https://www.flipkart.com/tvse-rp-3230-thermal-receipt-printer/p/itme13deac531208) showed approximately ₹7,350 on the research date; this is not a quote or purchase recommendation without checking the exact variant, local availability, warranty and taxes. No hardware was bought or tested.

Authenticated order controls download thermal KOT/bill jobs. The API rechecks the actual order location; KOTs require an accepted order and bills reuse scoped bill facts. The 42-column profile emits bounded printable ASCII plus fixed initialization/cut commands. Control bytes and unsupported text are rejected rather than stripped or misprinted. Hindi/Marathi and other Unicode need a verified OS driver/PDF/raster profile; do not call this raw profile multilingual.

Download the job, configure the physical printer on the operator's LAN, and submit deliberately:

```sh
node scripts/print-thermal.mjs /path/to/downloaded.escpos 192.168.1.50 --submit-once
```

The local tool connects only to the explicitly supplied private IPv4 address on TCP 9100. It does not accept remote destinations from a cloud HTTP request and does not automatically retry. TCP byte submission is not physical print confirmation; after a disconnect or timeout inspect the printer and existing ticket before a deliberate reprint. These jobs are marked as reprints and do not alter order, stock or financial state.

The regular authenticated PDF download was also corrected to handle binary content. Test the exact printer's paper width, item wrapping, notes, cutter, offline recovery, duplicate handling and language support before D1 acceptance. There is no unattended spooler, durable hardware outbox, printer acknowledgment or completed hardware qualification in this change.
