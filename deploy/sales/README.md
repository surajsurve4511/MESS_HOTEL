# HospitalityOS sales automation handover

**Start here.** Open the HubSpot board and Notion pilot tracker. HubSpot holds individual deals. Notion shows counts. The Linux computer runs the daily reminder. The next milestone is a verified automatic refresh.

## 1. Resume in a new ChatGPT conversation

Copy this prompt and attach this guide if the chat cannot read Notion.

> Help me finish HospitalityOS sales automation for MessMaster, DineMaster and StayServe. Read this handover and check which tools you can actually use. Start read-only. Check the connected HubSpot account, the HospitalityOS deal pipeline, the Notion tracker and the dev branch under deploy/sales. Tell me which reads worked, which writes are available and whether you can run commands on my Linux computer. If anything is unavailable, guide me through the local steps one at a time. Never ask me to paste keys into chat. Reuse existing records and the installed timer. Keep individual deal information in HubSpot and update only the aggregate snapshot in Notion. Verify counts, reminders and a repeat run before reporting success. Do not change production, send messages, add prospects, make purchases or change permissions. After verification, propose the next worldwide prospect research batch for review.

## 2. Before switching computers

Use the private handover for current counts and installation status. Check live data before making decisions. Automatic refresh requires independent credentials even if a chat can read both services.

The schedule runs at 09:00 Asia/Kolkata on Linux. It requires network access and a signed-in desktop for visible notifications. This is a one-way summary. It never creates HubSpot tasks, reads production subscriptions, sends emails, changes stages or collects payments.

## 3. Connections to check

In a new chat, check [Apps or Plugins](https://help.openai.com/en/articles/20001497-troubleshooting-plugins-and-apps-in-chatgpt) for the capabilities available on that account. Free access can vary. A connection alone does not guarantee reads, writes, scheduled runs or access to this computer.

- **HubSpot** — Use the account above. Verify that the assistant can list deals and read the product and pilot fields. Read access is sufficient for reporting.
- **Notion** — Check the sales desk, playbook, pilot checklist and tracker. Updating a snapshot requires edit access to the tracker.
- **GitLab or GitHub** — Use deploy/sales on dev. This portable version reads workspace settings from the local computer. Use the private configured copy if available.
- No Vercel, Supabase, Gmail or paid workflow connection is required for this job. After any plan downgrade, verify each provider still permits the required API operations.

## 4. Activate the computer

Run the installation steps below first on a new machine or when switching to this version. This code expects the HospitalityOS default deal pipeline. Check the remaining stage IDs in sync.mjs and the hos_ property names against your HubSpot settings before use. Set up a dedicated tracker page with a single top-level snapshot paragraph. Keep all account settings outside Git.

The ChatGPT connections do not supply the keys used by the independent timer. Enter keys only on your computer. Keep them out of Git, chat, Notion and screenshots.

1. In your HubSpot account, open Development → Keys → Service Keys. Create a [service key](https://developers.hubspot.com/blog/hubspot-service-keys-the-right-api-credential-for-data-integrations) with only `crm.objects.deals.read`. If unavailable, check with the account administrator before choosing another method.
2. In [Notion integrations](https://www.notion.so/my-integrations), create an internal connection with Read content and Update content. Give it access only to the pilot tracker. Keep exactly one paragraph beginning with `HospitalityOS snapshot ·` on that page.
3. Open a terminal as the Linux user who owns the timer. Run the command below once. Enter the numeric HubSpot account ID, the Notion tracker page UUID and the three numeric HubSpot internal stage IDs in the order New lead, Pilot active, Feedback and retest. Use the pipeline settings or ask a connected assistant to read the IDs. Then enter the HubSpot and Notion keys at the hidden prompts. The script starts a refresh. It replaces any previous keys in `~/.config/hos-sales/` with user-only files.

```bash
~/.local/share/hos-sales/connect.sh
```

**Only for a new computer or missing installation.** Use Linux with a running user systemd session, Node.js 24 at /usr/bin/node and notify-send. From the repository root run the following. If using the portable folder, open a terminal inside sales and skip the first line. Install on one host only.

```bash
cd deploy/sales
node sync.test.mjs
./install.sh
~/.local/share/hos-sales/connect.sh
```

## 5. Verify before relying on it

```bash
systemctl --user list-timers hos-sales.timer --no-pager
journalctl --user -u hos-sales.service -n 15 --no-pager
cat ~/.local/state/hos-sales/follow-ups.txt
systemctl --user start hos-sales.service
journalctl --user -u hos-sales.service -n 10 --no-pager
```

- Confirm the next 09:00 IST run. A successful service exit with “Offline reminder only” means keys are missing. Look for a dated summary instead.
- Compare every product count with the current HubSpot board. Open includes active and feedback deals. Due counts each open deal once. Reconcile missing products or unknown stages separately.
- Check the private file for deal links. Check Notion for one dated summary with counts only. Run twice with unchanged data and confirm the paragraph stays unique. Verify again after the next scheduled run.
- For 401 or 403, check key validity and permissions. For a missing Notion page or paragraph, check the shared page and marker. For network failures, reconnect and rerun. HubSpot failure leaves old results in place. Notion failure can leave a fresh local list beside an old tracker.
- If API access is unavailable, review HubSpot manually at 09:00, count each product and update just the dated Notion summary by hand. Treat stale counts as historical. Keep customer data private.
- To stop scheduling, run `systemctl --user disable --now hos-sales.timer`. Revoke the service keys when retiring the job.

## 6. Sales routine

Use one deal per business and product named “Business · Product”. Check duplicates and opt-outs. Assign an owner, record the source and schedule the next activity. Review deals with missing or overdue actions first.

1. **New lead → Qualified** — Confirm the business problem, decision maker, location, product fit and local requirements.
2. **Demo booked → Demo completed** — Agree on an operator task and show it with sample data. Record objections and interest. Share the [public pilot guide](https://mess-zeta-rust.vercel.app/pilot-guide).
3. **Pilot agreed → Pilot active** — Obtain acknowledgment and business approval. Agree on a success criterion. Record the actual start, expiry and review dates from the approved 14-day pilot. Use sample records only.
4. **Feedback and retest** — Check halfway through, on the review date, two days before expiry and at expiry. Record feedback, outcome and any restricted pilot record link. A stopped pilot requires a decision.
5. **Commercial review → Closed won or Closed lost** — Confirm approved scope, terms, currency and support. A passed pilot alone does not authorize billing. Record a confirmed conversion or the loss reason.

## 7. Continue worldwide prospect research

Review existing deals first. For the next batch, use official public business pages. Capture organization, country, service evidence, source URL, product and a question to verify fit. Check duplicates by business, domain and product. Keep prospects unqualified until someone confirms interest.

- **MessMaster** — Catered hostels and residential colleges. Ask how staff verify meal eligibility and fixed-period renewals.
- **DineMaster** — Restaurants and cafés. Ask how the team reconciles kitchen tickets with settled bills.
- **StayServe** — Hotels offering room service. Ask how staff check room charges before checkout.

Review language, currency, tax, data handling and support requirements for each market before making commitments. Present further prospects for review before adding them. Get separate approval for recipients and message content before outreach.
