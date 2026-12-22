# VINdesk

**A case desk for companies that buy vehicles at US auctions and ship them abroad.**

**[Open the live demo](https://mld10sar.github.io/vindesk/)** · sample data only · nothing to install

[![Watch the 22-second VINdesk promo on YouTube](media/vindesk-thumbnail.jpg)](https://www.youtube.com/watch?v=MFd3pm4_JLw)

▶ **Watch the promo:** [on YouTube](https://www.youtube.com/watch?v=MFd3pm4_JLw) · [16:9 file](media/vindesk-promo-16x9.mp4) · [vertical version for phones](media/vindesk-promo-vertical.mp4)

Customer questions arrive all day in WhatsApp groups: *"Did you get my payment?"*, *"When is my
car loaded?"*, *"Where is the title?"* VINdesk turns each one into a tracked case with an owner, a
follow-up date and a timer, sends it to the right department, and shows managers what is waiting
and why.

## What you can try in the demo

| Area | What it does |
| --- | --- |
| **Deadlines** | Payment and free-storage countdowns for every car won at Copart, IAAI or Manheim, with the fees avoided this month; auction rules are editable |
| **Action** | The day's work queue, sorted by urgency: overdue follow-ups, cases waiting too long, cases with no owner |
| **Parser** | Paste a customer's WhatsApp message; it finds the customer, the VIN (with check-digit validation) and the request type, and suggests the department |
| **Customers & vehicles** | Every customer, their vehicles by VIN, and the full case history per car |
| **Jobs** | A notebook for important tasks with reminders, separate from customer cases |
| **Policies & price list** | Each company keeps its own procedures, fees and customer-specific rates; reminders appear on matching cases |
| **Titles** | Look up whether a US title type can be exported (sample reference list) |
| **Storage** | Works out which storage days the customer pays and which the company pays |
| **Reports** | Workload, topics, waiting times, response targets, team performance |

Log in with **Demo Admin / 111111**, **Agent One / 222222** or **Agent Two / 333333**.
Your changes are saved only in your own browser; **Reset demo** at the bottom restores the sample data.

## How the demo works

There is no server. A small script in the page answers the app the same way the desktop server
does, so it opens instantly and works offline once loaded. All customers, vehicles, cases, prices and policies in the demo are invented.

## The full version

The desktop version runs on one office PC for the whole team (Python, no extra packages), with
role-based logins, daily verified backups, an audit trail, and an optional Google Sheets tracker
that mirrors every case, closes cases marked *Solved* in the sheet, and writes a weekly decision
report with charts.

Interested in using it for your company? Open an issue on this repository.
