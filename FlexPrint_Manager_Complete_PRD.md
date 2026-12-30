# FLEXPRINT MANAGER
## Complete Product Requirements Document (PRD)
### Flex Printing Shop Management Website

**Document purpose:** This document explains the complete requirements for a flex printing shop management website. It is written in simple, direct language so that developers, employees, business owners, and other AI assistants can understand it.

**Project name:** FlexPrint Manager  
**Project type:** Web-based flex printing business management system  
**Main users:** Shop owner, administrators, managers, and printing employees  
**Suggested technology:** React, Tailwind CSS, Node.js, Express.js, Supabase PostgreSQL, Supabase Auth, Recharts, and Vercel  
**Currency default:** Indian Rupees (INR)  
**Measurement support:** Feet and inches. Store measurements internally in a consistent base unit and convert for display.

---

# 1. PROJECT SUMMARY

FlexPrint Manager is a website for managing the daily work of a flex printing shop.

The website must help the shop manage:

- Flex rolls purchased by the shop.
- Different flex material types and quality levels.
- Roll purchase dates and first-use dates.
- Roll width and total roll length.
- Printing jobs and customer details.
- Printing dimensions in feet and inches.
- Printing prices and customer payments.
- Remaining material in each roll.
- Leftover flex pieces created after cutting.
- Reusable leftover material.
- Printing machines.
- Employees and their access permissions.
- Business reports, expenses, and activity history.

The most important feature is leftover material management.

When a large flex piece is cut for a customer, the remaining rectangular piece should be recorded as reusable stock. Before opening a new roll, employees should be able to search for a suitable leftover piece and use it if it matches the customer's required dimensions and material quality.

The system must also have an Admin Portal. The administrator must be able to manage users, machines, roll types, quality types, pricing, settings, and permissions without changing the website's source code.

The website should be simple and easy to use. Employees should be able to record a printing job in a few steps.

---

# 2. PROJECT GOALS

1. Keep all flex printing shop records in one place.
2. Reduce manual calculations.
3. Track every roll from purchase to completion.
4. Track the amount of material used for each printing job.
5. Record leftover flex pieces with their actual dimensions.
6. Reuse leftover pieces whenever they can fit a new job.
7. Reduce unnecessary use of new rolls.
8. Separate normal-quality and premium-quality material.
9. Support one or many printing machines.
10. Allow the administrator to configure the business.
11. Track customer charges and payments.
12. Generate daily, weekly, and monthly reports.
13. Keep a history of important stock and user actions.

---

# 3. IMPORTANT BUSINESS TERMS

## 3.1 Flex roll

A flex roll is a large roll of printing material purchased by the shop.

Each roll must have:
- A unique Roll ID.
- A material type.
- A quality type.
- A width.
- A total length.
- A purchase date.
- A first-use date, when it is first used.
- A purchase cost.
- A supplier, if known.
- A status.

## 3.2 Roll width and roll length

Width and length are two different measurements and must never be treated as the same value.

Example:
- Roll width: 10 feet.
- Total roll length: 100 feet.
- Total material area: 1,000 square feet.

The system must store roll width and total length separately.

A business may have rolls with different widths and lengths. The administrator should be able to configure the available sizes.

## 3.3 Material type and quality

The shop currently uses two material types:

- White Roll: normal-quality material.
- Black Roll: higher-quality or premium material.

These names describe the material/quality categories used by the shop. They do not mean that the printed design must be black-and-white or colour.

The website must keep material type separate from printing mode.

Printing mode may be:
- Colour printing.
- Black-and-white printing.
- Any other mode added by the administrator.

A printing job must record both the selected material type and the printing mode when relevant.

The administrator must be able to add more material types and quality categories later.

## 3.4 Printing job

A printing job is one customer order or one printing task.

Each job should record:
- Customer.
- Date.
- Required width.
- Required length.
- Measurement unit.
- Material type and quality.
- Printing mode.
- Machine.
- Source of material (new roll or leftover piece).
- Rate and pricing method.
- Total charge.
- Payment information.
- Notes.

## 3.5 Leftover piece

A leftover piece is a reusable rectangular piece of flex remaining after a printing job is cut from a roll or another leftover piece.

A leftover piece is not automatically useless scrap.

Each reusable piece must have:
- A unique Piece ID.
- Width.
- Length.
- Material type and quality.
- Original roll ID.
- Source printing job ID or source piece ID.
- Date created.
- Status.
- Storage location, if used.
- Notes.

## 3.6 Scrap

Scrap is material that cannot be reused or is damaged.

Scrap must be recorded separately from reusable leftover pieces.

---

# 4. USER TYPES AND PORTALS

The website must have separate access levels.

## 4.1 Admin Portal

The administrator controls the complete application.

The admin can:
- View all business information.
- Add, edit, and deactivate employees.
- Create and manage roles.
- Set permissions.
- Add and manage machines.
- Add and manage material types.
- Add and manage quality categories.
- Configure printing rates.
- Configure measurement options.
- View and manage rolls.
- View and manage leftover pieces.
- View and manage printing records.
- View payments and expenses.
- View reports.
- Change shop settings.
- View activity logs.
- Correct stock records with a reason.
- Export business data.

The system should support one or multiple administrator accounts.

## 4.2 Manager Portal

A manager can perform daily business operations according to permissions given by the admin.

Suggested manager permissions:
- View dashboard.
- Add printing jobs.
- View and manage rolls.
- View and manage leftover inventory.
- View customers.
- Record payments.
- View reports.
- Approve stock corrections, if permitted.

A manager must not automatically receive access to every admin setting.

## 4.3 Employee Portal

The employee portal must be simple.

Employees should be able to:
- View their dashboard.
- Add a printing job.
- Search available leftover pieces.
- Select an available roll.
- View material availability.
- Record actual leftover dimensions.
- View permitted printing history.
- View assigned machine information.

Employees should not be able to:
- Manage admin accounts.
- Change global settings.
- Change default pricing unless permitted.
- Delete important records without permission.
- View restricted financial reports.

## 4.4 Role-based access control

The admin must be able to customize permissions.

Suggested default permissions:

| Feature | Admin | Manager | Employee |
|---|---|---|---|
| View dashboard | Yes | Yes | Limited |
| Add printing job | Yes | Yes | Yes |
| Add flex roll | Yes | Yes | Optional |
| View roll inventory | Yes | Yes | Yes |
| Edit roll | Yes | Optional | No |
| View leftover pieces | Yes | Yes | Yes |
| Edit leftover piece | Yes | Optional | Limited |
| Delete records | Yes | Optional | No |
| Manage machines | Yes | No | No |
| Manage employees | Yes | No | No |
| Change pricing | Yes | Optional | No |
| View financial reports | Yes | Yes | No |
| Change system settings | Yes | No | No |
| View activity logs | Yes | Optional | No |

The permission table is a default. The admin must be able to change permissions.

---

# 5. WEBSITE NAVIGATION

## 5.1 Admin navigation

The Admin Portal should contain:

1. Admin Dashboard
2. Flex Rolls
3. Leftover Inventory
4. Printing Records
5. Customers
6. Payments
7. Machines
8. Employees
9. Roles and Permissions
10. Material Types and Quality
11. Pricing Management
12. Suppliers
13. Reports and Analytics
14. Expenses
15. Settings
16. Activity Logs

## 5.2 Employee navigation

The Employee Portal should contain:

1. Employee Dashboard
2. Add Printing Job
3. Search Leftover Flex
4. Available Flex Rolls
5. Printing History
6. Customer Details, if permitted
7. My Account

The employee portal should show only the options the employee is allowed to use.

---

# 6. MODULE 1: DASHBOARD

The dashboard is the first page shown after login.

## 6.1 Admin dashboard cards

Display:
- Total rolls purchased.
- Active rolls.
- Completed rolls.
- Total reusable leftover pieces.
- Total available leftover material.
- Total printing jobs.
- Total machines.
- Active employees.
- Today's printing revenue.
- Monthly printing revenue.
- Pending customer payments.
- Material purchase expenses.

## 6.2 Employee dashboard

Display:
- Add Printing Job button.
- Available rolls.
- Available leftover pieces.
- Recently completed jobs.
- Jobs completed today.
- Assigned machine.
- Low-stock or unavailable-material alerts.

## 6.3 Dashboard sections

Show:
- Currently active rolls.
- Recently added rolls.
- Recently used leftover pieces.
- Recent printing jobs.
- Low-stock alerts.
- Pending payments, only for authorized users.
- Daily and monthly summaries.

The Add Printing Job button should be easy to find.

---

# 7. MODULE 2: FLEX ROLL MANAGEMENT

This module manages rolls purchased by the shop.

## 7.1 Add a new roll

The Add Roll form should contain:

| Field | Required? | Description |
|---|---|---|
| Roll ID | Automatic | Unique ID, such as ROLL-001 |
| Roll name | Optional | A name for easy identification |
| Material type | Yes | White, Black, or another configured type |
| Quality category | Yes | Normal, Premium, or configured category |
| Roll width | Yes | Width of the material |
| Total roll length | Yes | Total length available when purchased |
| Measurement unit | Yes | Feet or inches |
| Purchase date | Yes | Date the shop bought the roll |
| First-use date | When first used | Date the roll was first used |
| Purchase price | Yes | Amount paid for the roll |
| Supplier | Optional | Supplier name |
| Assigned machine | Optional | Machine using the roll |
| Status | Automatic/selectable | Active, Completed, Inactive |
| Notes | Optional | Additional details |

The purchase date and first-use date must be separate.

The first-use date should be recorded when the roll is first used, not necessarily when it is purchased.

## 7.2 Roll types

Initially configure:
- White Roll: normal quality.
- Black Roll: premium quality.

Do not hardcode these values in the application.

The admin must be able to:
- Add a material type.
- Rename a material type.
- Add a quality category.
- Change its description.
- Activate or deactivate a type.
- Set default rates for a type.

Historical records must retain the material type and quality that applied when the job was completed.

## 7.3 Roll status

Use:
- Active: roll is available for use.
- Completed: roll has been fully used.
- Inactive: roll is temporarily unavailable.
- Damaged: roll cannot be used, if required.

The system may allow multiple active rolls.

The active roll should be selected by material type, machine compatibility, and availability. Do not assume that only one roll can be active across the entire shop.

## 7.4 Roll details page

When a user opens a roll, show:
- Roll ID.
- Material type and quality.
- Purchase date.
- First-use date.
- Original width.
- Original length.
- Remaining material.
- Purchase price.
- Supplier.
- Assigned machine.
- Printing jobs using the roll.
- Leftover pieces created from the roll.
- Completion date.
- Stock transaction history.

## 7.5 Roll stock rules

The system must:
- Reduce roll stock when material is used.
- Prevent usage beyond available stock.
- Keep a history of every usage.
- Update stock when a job is edited or cancelled.
- Mark a roll completed when its usable stock reaches zero.
- Allow authorized users to correct stock with a reason.
- Keep old roll records for reporting.

---

# 8. MODULE 3: PRINTING RECORDS

This module records every printing job.

## 8.1 Add a printing job

The form should contain:

| Field | Required? | Example |
|---|---|---|
| Printing ID | Automatic | PRINT-001 |
| Printing date | Yes | 26-12-2026 |
| Customer | Optional/configurable | Ravi |
| Customer phone | Optional | Customer phone |
| Job description | Optional | Birthday banner |
| Required width | Yes | 6 feet |
| Required length | Yes | 4 feet |
| Measurement unit | Yes | Feet or inches |
| Material type | Yes | White |
| Quality | Yes | Normal |
| Printing mode | Configurable | Colour |
| Machine | Yes, if machines are configured | Machine 01 |
| Material source | Yes | New roll or leftover piece |
| Roll/Piece ID | Yes | ROLL-001 or WST-001 |
| Pricing method | Yes | Per foot, per square foot, fixed, or configured method |
| Rate | Yes | Current applicable rate |
| Total amount | Calculated/editable by permission | ₹360 |
| Payment status | Configurable | Paid, Pending, Partially Paid |
| Notes | Optional | Additional instructions |

The form should be easy to complete and should use sensible defaults.

## 8.2 Feet and inches

The application must support feet and inches.

Examples:
- 6 feet.
- 4 feet.
- 24 inches.
- 6 feet 6 inches, if mixed input is supported.

The system must convert measurements correctly.

Recommended internal storage:
- Store dimensions in inches or another single consistent base unit.
- Convert to feet and inches for display.
- Use decimal-safe calculations.
- Do not mix feet and inches without conversion.

Conversion:
- 1 foot = 12 inches.
- Feet = inches / 12.
- Inches = feet × 12.

## 8.3 Pricing methods

The system must support configurable pricing methods.

Possible methods:
1. Per running foot.
2. Per square foot.
3. Fixed price per job.
4. Custom price entered for a job.

The admin decides which methods are available and sets the rates.

### Per running foot example

If the job uses 10 running feet and the rate is ₹15 per foot:

10 × ₹15 = ₹150.

### Per square foot example

If the printed size is 6 feet × 4 feet:

Area = 6 × 4 = 24 square feet.

If the rate is ₹15 per square foot:

24 × ₹15 = ₹360.

The application must not assume that every shop uses the same pricing method.

The selected pricing method and rate must be saved with the job. Changing future rates must not change old printing records.

## 8.4 Printing history

Display a table with:
- Date.
- Printing ID.
- Customer.
- Material type.
- Quality.
- Machine.
- Printed dimensions.
- Material source.
- Quantity used.
- Total amount.
- Payment status.

Provide filters for:
- Date range.
- Customer.
- Material type.
- Quality.
- Machine.
- Roll ID.
- Leftover Piece ID.
- Payment status.
- Amount.

Authorized users can edit or cancel a record.

When a record is edited or cancelled, the system must correctly reverse and recalculate stock and leftover records.

Do not permanently delete important business history without an audit record.

---

# 9. MODULE 4: LEFTOVER FLEX MANAGEMENT

This is one of the most important modules in the entire system.

The system must treat reusable leftover pieces as separate inventory items.

## 9.1 Main purpose

When a printing job is cut from a roll, some material may remain.

The remaining rectangular pieces should be saved as reusable inventory.

Before an employee uses a new roll, the website should check whether a suitable leftover piece is available.

## 9.2 Example: 10-foot roll width

Assume:
- Roll width is 10 feet.
- Customer needs a 6 feet × 4 feet print.
- The job is positioned so that 6 feet of the roll width is used and 4 feet of the roll width remains over a 4-foot feed length.

The resulting layout is:
- Printed section: 6 feet × 4 feet.
- Leftover section: 4 feet × 4 feet.

The 4 feet × 4 feet piece should be saved as a reusable leftover item.

This example assumes the 10-foot dimension is the roll width. The application must always store width and feed length separately.

## 9.3 Leftover piece fields

| Field | Description |
|---|---|
| Piece ID | Unique ID, such as WST-001 |
| Original roll ID | Roll from which the piece came |
| Source job ID | Printing job that created the piece |
| Parent piece ID | Previous leftover piece, if applicable |
| Material type | White, Black, or configured type |
| Quality | Normal, Premium, or configured quality |
| Width | Actual remaining width |
| Length | Actual remaining length |
| Unit | Feet or inches |
| Date created | Date the piece was created |
| Status | Available, Reserved, Partially Used, Fully Used, Damaged, or Scrap |
| Storage location | Optional physical location |
| Notes | Optional details |

## 9.4 Leftover inventory page

Display:
- Piece ID.
- Material type.
- Quality.
- Width.
- Length.
- Date created.
- Original roll.
- Current status.
- Storage location.

Provide:
- Search.
- Filters.
- Sorting.
- Dimension matching.
- Material type filtering.
- Quality filtering.
- Status filtering.
- Date filtering.

## 9.5 Leftover statuses

Use:
- Available: ready for use.
- Reserved: kept for a specific job.
- Partially Used: some material has been used and a new remainder may exist.
- Fully Used: no reusable material remains.
- Damaged: cannot be reused.
- Scrap: recorded as unusable material.

## 9.6 Search leftover pieces before using a new roll

When an employee enters a new printing requirement, the system must search the leftover inventory first.

Example:
- Customer needs 4 feet × 4 feet.
- Required material: White.
- Required quality: Normal.

The system should show suitable available White pieces.

Possible results:
- Exact match: 4 × 4 feet.
- Larger piece: 5 × 4 feet, which can be cut to 4 × 4 feet.
- Rotated match, if rotation is allowed.
- No suitable match.

The employee should be able to select a suitable piece.

The system must not suggest a piece that is too small in either dimension.

## 9.7 Leftover cutting example

Available leftover piece:
- 5 feet × 4 feet.

New customer requirement:
- 4 feet × 4 feet.

After cutting:
- Used for job: 4 feet × 4 feet.
- New reusable leftover: 1 foot × 4 feet.

The original 5 × 4 piece must be marked as consumed.
The new 1 × 4 piece must receive a new Piece ID.
The new piece must retain its source history.

## 9.8 Cutting calculation rules

Do not calculate reusable leftover pieces by subtracting only the printed area from the original area.

Area alone cannot describe the actual shape and dimensions of a reusable piece.

The application must track:
- Original roll width.
- Available roll length.
- Job width.
- Job feed length.
- Cutting orientation.
- Machine margins, if applicable.
- Actual rectangular leftover dimensions.
- Material type and quality.

For the first version:
- Use a simple rectangular cutting layout.
- Support rotating the job only when allowed.
- Calculate rectangular leftover sections.
- Ask the employee to confirm the actual cut.
- Allow authorized manual correction.
- Save each reusable rectangular piece separately.
- Record unusable scrap separately.

A future version may use a 2D rectangle-packing algorithm to improve material usage.

## 9.9 Leftover reservation

An employee or manager may reserve a leftover piece for a specific job.

Reserved pieces must not appear as freely available stock for other jobs.

A reservation must be released if the job is cancelled.

## 9.10 Leftover history

For each piece, show:
- Where it came from.
- Which roll it came from.
- Which printing job created it.
- Whether it was cut from another leftover piece.
- Which jobs used it.
- What new pieces were created from it.
- Its final status.

This creates a traceable material history.

---

# 10. MODULE 5: MACHINE MANAGEMENT

The system must support one or multiple printing machines.

The administrator must be able to add machines without changing application code.

## 10.1 Machine fields

| Field | Description |
|---|---|
| Machine ID | Unique ID, such as MAC-001 |
| Machine name | Name of the machine |
| Machine model | Optional model |
| Supported material types | White, Black, or configured types |
| Maximum roll width | Maximum supported width |
| Assigned employees | Employees who can use it |
| Status | Active, Inactive, Maintenance |
| Notes | Optional details |

## 10.2 Machine features

Admin can:
- Add a machine.
- Edit machine details.
- Deactivate a machine.
- Record machine maintenance.
- Assign employees.
- Set supported material types.
- Set maximum roll width.
- View jobs completed by the machine.
- View material consumption by machine.
- View machine activity reports.

The system must check machine compatibility before allowing a job to use a roll or leftover piece.

A machine may support only selected material types or widths.

## 10.3 Machine reporting

Reports should show:
- Number of jobs per machine.
- Total material used.
- Material type used.
- Revenue by machine, if permitted.
- Maintenance status.
- Employee activity by machine.

---

# 11. MODULE 6: CUSTOMER MANAGEMENT

The shop may store customer details for repeat orders and payment tracking.

Customer fields:
- Customer ID.
- Customer name.
- Phone number.
- Address, optional.
- Notes.
- Total jobs.
- Total billed amount.
- Total paid amount.
- Pending amount.

Features:
- Add customer.
- Edit customer.
- Search customer.
- View customer printing history.
- View customer payment history.
- View pending balances.

Customer details should be optional for quick walk-in jobs if the shop allows anonymous records.

---

# 12. MODULE 7: PRICING MANAGEMENT

The admin must be able to configure printing prices.

## 12.1 Pricing configuration

Rates may depend on:
- Material type.
- Quality category.
- Machine.
- Printing mode.
- Pricing method.
- Job type.
- Effective date.

Example configuration:

| Material | Pricing method | Example rate |
|---|---|---:|
| White | Per running foot | ₹15 |
| Black | Per running foot | ₹20 |
| White | Per square foot | ₹12 |
| Black | Per square foot | ₹18 |

These are example values only. The shop admin must enter the actual rates.

## 12.2 Pricing rules

The system should support:
- Per running foot.
- Per square foot.
- Fixed price per job.
- Custom job price.

The admin can:
- Add a pricing rule.
- Edit a future pricing rule.
- Set an effective date.
- Disable a pricing rule.
- Set machine-specific rates.
- Set material-specific rates.
- Set quality-specific rates.

Existing printing records must keep the original rate and calculation method.

---

# 13. MODULE 8: PAYMENTS AND BILLING

The system must separate material purchase cost from customer printing charges.

## 13.1 Material purchase cost

This is the amount paid by the shop to purchase a flex roll.

Example:
- Roll purchase price: ₹2,000.

## 13.2 Customer printing charge

This is the amount charged to the customer for a printing job.

Example:
- Job charge: ₹360.

## 13.3 Payment fields

Each printing job may have:
- Total amount.
- Amount paid.
- Pending amount.
- Payment status.
- Payment date.
- Payment method.
- Transaction reference, if available.
- Notes.

Payment methods may include:
- Cash.
- UPI.
- Bank transfer.
- Other methods configured by admin.

Payment statuses:
- Paid.
- Pending.
- Partially Paid.

Pending amount = Total amount - Amount paid.

The system must support multiple payment transactions for one printing job.

## 13.4 Invoice

The system should support printable invoices.

An invoice may include:
- Shop details.
- Invoice number.
- Invoice date.
- Customer details.
- Printing job details.
- Dimensions.
- Material type.
- Quantity.
- Rate.
- Total.
- Amount paid.
- Pending amount.

Invoice generation may be included in the first or a later development phase.

---

# 14. MODULE 9: REPORTS AND ANALYTICS

Reports should be generated from saved records.

## 14.1 Daily report

Display:
- Number of jobs.
- Total material used.
- Total Colour printing jobs.
- Total black-and-white printing jobs.
- Material-wise usage.
- Total billed amount.
- Amount collected.
- Pending payments.
- Roll usage.
- Leftover pieces created.

## 14.2 Weekly and monthly reports

Display:
- Total jobs.
- Total White material used.
- Total Black material used.
- Total material purchased.
- Total material consumed.
- Total reusable leftover stock.
- Total scrap.
- Total revenue.
- Total payments collected.
- Pending payments.
- Material purchase expenses.
- Machine-wise activity.

## 14.3 Roll usage report

For each roll:
- Purchase date.
- First-use date.
- Original width.
- Original length.
- Total material used.
- Remaining material.
- Number of jobs.
- Number of leftover pieces created.
- Completion date.
- Purchase cost.

## 14.4 Leftover report

Display:
- Total available pieces.
- Pieces by material type.
- Pieces by quality.
- Pieces by size.
- Pieces reserved.
- Pieces partially used.
- Pieces damaged.
- Pieces fully used.
- Reusable material saved.

## 14.5 Machine report

Display:
- Jobs per machine.
- Material usage per machine.
- Machine availability.
- Maintenance records.
- Revenue per machine, if permitted.

## 14.6 Export

Authorized users should be able to export:
- Printing records.
- Roll records.
- Leftover inventory.
- Customer records.
- Payments.
- Expenses.
- Reports.

Support CSV and Excel exports.

---

# 15. MODULE 10: EXPENSE MANAGEMENT

The system should record business expenses if the shop wants to track profit.

Expense examples:
- Flex roll purchases.
- Ink purchases.
- Machine maintenance.
- Electricity.
- Delivery.
- Other shop expenses.

Expense fields:
- Expense ID.
- Date.
- Category.
- Description.
- Amount.
- Supplier or payee.
- Payment method.
- Notes.
- Attachment, optional.

Revenue and expenses must be shown separately.

Do not label total printing charges as profit.

Profit calculations should account for the expenses and material costing method selected by the business. A simple revenue-minus-recorded-expenses figure should be labelled clearly as an estimate if it does not include all costs.

---

# 16. MODULE 11: ADMIN PORTAL

The Admin Portal is a core part of the system.

It must allow the owner or authorized administrator to manage the complete application.

## 16.1 Admin dashboard

Display:
- Total rolls.
- Active rolls.
- Completed rolls.
- Available leftover pieces.
- Total printing jobs.
- Total machines.
- Total employees.
- Daily revenue.
- Monthly revenue.
- Total expenses.
- Pending payments.
- Material usage.
- Recent activity.

## 16.2 User management

Admin can:
- Create employee accounts.
- Create manager accounts.
- Create additional admin accounts.
- Edit user details.
- Activate or deactivate accounts.
- Reset passwords through a secure process.
- Assign roles.
- Assign machines.
- Assign permissions.
- View user activity.

Passwords must never be stored as plain text.

## 16.3 Role and permission management

Admin can:
- Create roles.
- Rename roles.
- Add permissions.
- Remove permissions.
- Assign roles to users.
- Override selected permissions where required.

All permission checks must happen on the backend, not only in the frontend.

## 16.4 Dynamic configuration

Admin must be able to manage:
- Material types.
- Quality categories.
- Printing modes.
- Machines.
- Machine compatibility.
- Suppliers.
- Pricing methods.
- Printing rates.
- Payment methods.
- Measurement units.
- Shop information.
- Other configurable options.

The application must use database-driven configuration instead of hardcoded dropdown values.

## 16.5 Activity logs

Record important actions:
- User login.
- Roll added.
- Roll edited.
- Printing job created.
- Printing job edited.
- Printing job cancelled.
- Leftover piece created.
- Leftover piece consumed.
- Stock adjusted.
- Payment recorded.
- Pricing changed.
- Machine added or edited.
- Employee added or deactivated.
- Permission changed.

Each activity log should record:
- User.
- Action.
- Date and time.
- Affected record.
- Previous value, when relevant.
- New value, when relevant.
- Reason, when required.

---

# 17. MODULE 12: SETTINGS

Settings should be available to authorized administrators.

Settings include:
- Shop name.
- Shop logo.
- Shop address.
- Contact number.
- Currency.
- Default measurement unit.
- Available measurement units.
- Default pricing method.
- Default printing rates.
- Material types.
- Quality categories.
- Printing modes.
- Payment methods.
- Invoice settings.
- Backup settings.
- User and security settings.

The admin must be able to change business settings without editing source code.

---

# 18. COMPLETE PRINTING WORKFLOW

This is the main workflow employees should follow.

1. Employee logs in.
2. Employee opens Add Printing Job.
3. Employee enters the customer's required width and length.
4. Employee selects material type and quality.
5. Employee selects printing mode, if applicable.
6. System checks available leftover pieces first.
7. System displays exact matches and pieces that can be cut to the required size.
8. Employee selects a suitable leftover piece if available.
9. If no suitable leftover exists, the system suggests a compatible new roll.
10. Employee selects a compatible machine.
11. System validates machine and material compatibility.
12. System calculates the cutting layout.
13. Employee confirms the actual cut and leftover dimensions.
14. System calculates the printing charge using the selected pricing rule.
15. Employee records payment details, if available.
16. Employee saves the job.
17. System updates the source roll or leftover stock.
18. System creates new reusable leftover records.
19. System records unusable scrap separately.
20. System saves the material transaction and activity history.
21. Printing job appears in printing history and reports.

All stock updates, leftover creation, and job saving must happen together in a database transaction. If any required operation fails, the system must not leave partially updated stock.

---

# 19. IMPORTANT BUSINESS RULES

1. Every roll must have a unique Roll ID.
2. Every leftover piece must have a unique Piece ID.
3. Roll width and roll length must be stored separately.
4. Purchase date and first-use date must be separate.
5. White and Black are material/quality categories, not printing modes.
6. Printing mode must be stored separately from material type.
7. A printing job must use a compatible material type and quality.
8. A printing job must use a compatible machine.
9. The requested dimensions must fit the selected source material.
10. The system must check leftover inventory before suggesting a new roll.
11. A leftover piece must not be suggested if it is too small.
12. Rotation should be considered only when allowed by the job and machine.
13. Material stock must not become negative.
14. Every material usage must create a stock transaction.
15. Every reusable leftover must have source history.
16. Scrap and reusable leftover pieces must be separate.
17. Reserved pieces must not be available to other jobs.
18. Cancelling a job must reverse its stock effects safely.
19. Editing a job must recalculate material usage and leftover pieces.
20. Old printing records must remain available.
21. Old jobs must retain the price used at the time.
22. Deactivated material types must remain visible in historical records.
23. Only authorized users may edit or correct stock.
24. Every manual stock correction must include a reason.
25. All important actions must be logged.
26. The system must support decimal measurements and prices.
27. All calculations must use a consistent internal measurement unit.
28. All important forms must validate input before saving.
29. The system must show clear success and error messages.
30. The application must not silently discard material or payment history.

---

# 20. DATABASE DESIGN

Recommended database: Supabase PostgreSQL.

The following tables are recommended.

## 20.1 users
Stores user account details.

Suggested fields:
- id
- full_name
- phone
- email or username
- role_id
- account_status
- created_at
- updated_at

Authentication credentials should be managed securely by Supabase Auth or a secure authentication system.

## 20.2 roles
Stores role names.

Suggested fields:
- id
- role_name
- description
- created_at

## 20.3 permissions
Stores individual permission definitions.

Suggested fields:
- id
- permission_key
- description

## 20.4 role_permissions
Connects roles to permissions.

Suggested fields:
- role_id
- permission_id

## 20.5 user_permissions
Stores optional user-specific permission overrides.

Suggested fields:
- user_id
- permission_id
- allowed

## 20.6 flex_material_types
Stores material types such as White and Black.

Suggested fields:
- id
- name
- description
- quality_category_id
- active
- created_at

## 20.7 quality_categories
Stores quality categories such as Normal and Premium.

Suggested fields:
- id
- name
- description
- active

## 20.8 flex_rolls
Stores purchased rolls.

Suggested fields:
- id
- roll_code
- material_type_id
- quality_category_id
- width
- original_length
- remaining_length
- measurement_unit
- purchase_date
- first_use_date
- purchase_price
- supplier_id
- assigned_machine_id
- status
- notes
- created_at
- updated_at

## 20.9 machines
Stores machine details.

Suggested fields:
- id
- machine_code
- machine_name
- model
- maximum_roll_width
- status
- notes
- created_at

## 20.10 machine_material_types
Stores material types supported by each machine.

Suggested fields:
- machine_id
- material_type_id

## 20.11 machine_employees
Stores employee machine assignments.

Suggested fields:
- machine_id
- user_id

## 20.12 customers
Stores customer details.

Suggested fields:
- id
- customer_name
- phone
- address
- notes
- created_at

## 20.13 printing_records
Stores printing jobs.

Suggested fields:
- id
- printing_code
- customer_id
- printing_date
- required_width
- required_length
- measurement_unit
- material_type_id
- quality_category_id
- printing_mode
- machine_id
- material_source_type
- source_roll_id
- source_piece_id
- pricing_method
- rate
- total_area
- total_amount
- status
- notes
- created_by
- created_at
- updated_at

## 20.14 leftover_pieces
Stores reusable leftover pieces.

Suggested fields:
- id
- piece_code
- original_roll_id
- source_printing_record_id
- parent_piece_id
- material_type_id
- quality_category_id
- width
- length
- measurement_unit
- status
- storage_location
- created_date
- notes
- created_at
- updated_at

## 20.15 material_transactions
Stores all material movements.

Suggested fields:
- id
- material_source_type
- source_roll_id
- source_piece_id
- transaction_type
- quantity_or_dimensions
- related_printing_record_id
- related_piece_id
- reason
- created_by
- created_at

Transaction types may include:
- Purchase.
- Printing usage.
- Leftover created.
- Leftover consumed.
- Stock correction.
- Damage.
- Scrap.
- Reversal.

For dimensional material, transactions should store enough information to understand the actual rectangular material movement. Do not rely only on square-foot totals.

## 20.16 payments
Stores customer payments.

Suggested fields:
- id
- printing_record_id
- customer_id
- amount
- payment_date
- payment_method
- transaction_reference
- notes
- created_by

## 20.17 pricing_rules
Stores configurable rates.

Suggested fields:
- id
- material_type_id
- quality_category_id
- machine_id
- printing_mode
- pricing_method
- rate
- effective_from
- effective_to
- active

## 20.18 suppliers
Stores supplier details.

Suggested fields:
- id
- supplier_name
- phone
- address
- notes

## 20.19 expenses
Stores business expenses.

Suggested fields:
- id
- expense_date
- category
- description
- amount
- supplier_id
- payment_method
- created_by
- created_at

## 20.20 shop_settings
Stores business configuration.

Suggested fields:
- id
- setting_key
- setting_value
- updated_by
- updated_at

## 20.21 activity_logs
Stores important user actions.

Suggested fields:
- id
- user_id
- action
- entity_type
- entity_id
- old_values
- new_values
- reason
- created_at

Use foreign keys, database constraints, indexes, and appropriate access policies.

Use database transactions for operations that change printing records, roll stock, leftover pieces, payments, and material transactions.

---

# 21. DATABASE RELATIONSHIPS

Main relationships:

- One material type can have many rolls.
- One quality category can have many rolls.
- One roll can be used by many printing jobs.
- One machine can process many printing jobs.
- One machine can support many material types.
- One customer can have many printing jobs.
- One printing job can have multiple payment transactions.
- One roll can create many leftover pieces.
- One printing job can create many leftover pieces.
- One leftover piece can create new leftover pieces when partially cut.
- One user can create many printing jobs.
- One user can create many activity logs.
- One role can contain many permissions.

The leftover-piece relationship must support a parent-child history so that every new piece can be traced back to its original roll.

---

# 22. TECHNICAL ARCHITECTURE

Recommended stack:

## Frontend
- React.js.
- Tailwind CSS.
- React Router.
- Recharts for charts.
- A form validation library.

## Backend
- Node.js.
- Express.js.
- REST API.
- Server-side validation.
- Role and permission checks.

## Database and authentication
- Supabase PostgreSQL.
- Supabase Auth.
- Row Level Security.
- Database transactions or secure database functions for stock operations.

## Hosting
- Vercel for frontend.
- A suitable Node.js hosting platform for the Express API, or Supabase Edge Functions where appropriate.
- Supabase for database and authentication.

## Important security requirements
- Never store passwords in plain text.
- Never trust frontend-only permission checks.
- Validate all data on the backend.
- Use Row Level Security or equivalent database access policies.
- Restrict access to financial records.
- Protect admin routes.
- Keep audit logs.
- Back up important business data.
- Use secure environment variables.
- Do not expose secret keys in frontend code.

---

# 23. USER INTERFACE AND DESIGN REQUIREMENTS

The website should be simple and clear.

Recommended design:
- Light background.
- Blue primary colour.
- Green for available or paid.
- Orange for low stock or warning.
- Red for errors or damaged stock.
- Large readable text.
- Clear buttons.
- Simple tables.
- Responsive layout.
- Mobile-friendly forms.
- Minimal animations.
- Easy navigation.

Important buttons:
- Add New Roll.
- Add Printing Job.
- Search Leftover Flex.
- Add Leftover Piece.
- Add Customer.
- Record Payment.
- Add Machine.
- Add Employee.

The employee portal should use fewer options than the admin portal.

Forms should:
- Have clear labels.
- Use dropdowns for configured values.
- Use date pickers for dates.
- Use number inputs for dimensions and prices.
- Show calculated amounts.
- Show stock availability before saving.
- Show validation errors clearly.
- Ask for confirmation before important actions.

---

# 24. NON-FUNCTIONAL REQUIREMENTS

## Performance
- Common pages should load quickly.
- Search should work efficiently with large inventory records.
- Reports should support date filters.
- Database queries should use appropriate indexes.

## Reliability
- Stock must not become incorrect after failed operations.
- Important operations must use database transactions.
- The system must retain history.
- Errors must be logged.

## Security
- Role-based access.
- Backend permission checks.
- Secure authentication.
- Protected admin portal.
- Database access policies.
- Audit logs.

## Usability
- Employees should be able to create a printing job with minimal steps.
- The interface should work on desktop, tablet, and mobile.
- Common actions should be easy to find.
- The website should use simple language.

## Scalability
- Support more employees.
- Support more machines.
- Support more material types.
- Support more quality categories.
- Support more shop locations in a future version, if needed.

---

# 25. VALIDATION AND ERROR HANDLING

The system must prevent:
- Negative dimensions.
- Zero or invalid dimensions.
- Negative prices.
- Printing jobs larger than available material.
- Use of damaged or unavailable pieces.
- Use of incompatible machines.
- Use of the wrong material quality.
- Duplicate roll IDs.
- Duplicate leftover Piece IDs.
- Invalid payment amounts.
- Stock becoming negative.
- Unauthorized stock corrections.

Show clear messages such as:
- "The requested size is larger than the available piece."
- "No matching leftover piece is available."
- "This machine does not support the selected material."
- "The selected roll does not have enough material."
- "Please enter valid width and length."
- "This piece is already reserved."
- "You do not have permission to perform this action."

---

# 26. IMPORTANT EDGE CASES

Developers must consider these situations:

1. A roll is purchased today but used for the first time later.
2. A roll has a different width from another roll.
3. A roll has only a small amount of material remaining.
4. A printing job uses a leftover piece instead of a new roll.
5. A leftover piece is larger than the required job.
6. A leftover piece can fit only after rotation.
7. A leftover piece is too small.
8. A leftover piece is damaged.
9. A leftover piece is reserved by another employee.
10. A printing job is cancelled after stock has been updated.
11. A printing job is edited after leftovers have been created.
12. An employee enters incorrect leftover dimensions.
13. A machine is under maintenance.
14. A machine does not support a selected material.
15. A material type is deactivated after old jobs have used it.
16. A pricing rule changes after a job is completed.
17. A customer makes multiple partial payments.
18. An employee leaves the shop and their account is deactivated.
19. Two employees try to use the same leftover piece at the same time.
20. A database operation fails while saving a job.

The system must prevent two employees from reserving or consuming the same piece simultaneously.

---

# 27. DEVELOPMENT PHASES

Build the application in stages.

## Phase 1: Basic application
- Login.
- User roles.
- Dashboard.
- Basic navigation.
- Database connection.

## Phase 2: Roll management
- Add rolls.
- White and Black material types.
- Quality categories.
- Purchase date.
- First-use date.
- Roll dimensions.
- Purchase price.
- Remaining stock.
- Roll history.

## Phase 3: Printing management
- Add customers.
- Add printing jobs.
- Enter width and length.
- Support feet and inches.
- Select material.
- Select machine.
- Configure pricing.
- Calculate printing charges.
- Save printing history.

## Phase 4: Leftover management
- Create leftover pieces.
- Store actual dimensions.
- Search available pieces.
- Match requested dimensions.
- Support rotation when allowed.
- Cut larger leftover pieces.
- Create new leftover pieces.
- Track parent and child pieces.
- Record scrap.
- Track reservations.
- Update stock safely.

## Phase 5: Admin portal
- Admin dashboard.
- Employee management.
- Roles and permissions.
- Machine management.
- Material type management.
- Quality management.
- Pricing management.
- Settings.
- Activity logs.

## Phase 6: Payments and reports
- Payment records.
- Partial payments.
- Pending balances.
- Invoices.
- Daily reports.
- Monthly reports.
- Machine reports.
- Roll reports.
- Leftover reports.
- Export to CSV and Excel.

## Phase 7: Testing and deployment
- Test stock calculations.
- Test leftover calculations.
- Test editing and cancellation.
- Test permissions.
- Test multiple employees.
- Test simultaneous use of inventory.
- Test mobile layout.
- Test database security.
- Deploy the application.
- Configure backups.

---

# 28. MVP: FIRST VERSION REQUIREMENTS

The first working version should focus on the most important features.

Must-have features:
1. Login.
2. Admin and employee roles.
3. Dashboard.
4. Add White and Black rolls.
5. Record roll width and total length.
6. Record purchase and first-use dates.
7. Add printing jobs.
8. Enter printing width and length.
9. Support feet and inches.
10. Calculate printing charges.
11. Update roll stock.
12. Create leftover pieces.
13. Search leftover pieces.
14. Reuse suitable leftover pieces.
15. Add and manage machines.
16. Basic employee management.
17. Basic admin settings.
18. Printing history.
19. Basic reports.

Later features:
- Advanced rectangle-packing optimization.
- Printable invoices.
- Advanced financial analytics.
- WhatsApp reminders.
- Multi-branch management.
- Advanced machine maintenance.
- Automated backups and advanced reporting.

---

# 29. ACCEPTANCE TESTS

The application should not be considered complete until these tests pass.

## Test 1: Add a new roll
Given a new White roll is purchased, when the admin enters its width, total length, purchase date, and purchase price, the roll should be saved with a unique ID.

## Test 2: Record first use
Given a purchased roll has not been used, when the first printing job uses it, the system should record the first-use date.

## Test 3: Add a printing job
Given a valid job and compatible material, when the employee saves the job, the printing record and stock transaction should be saved.

## Test 4: Create a leftover
Given a 10-foot-wide roll and a confirmed 6 × 4-foot cutting layout that leaves a 4 × 4-foot rectangle, the system should create a 4 × 4-foot leftover piece.

## Test 5: Search leftover
Given an available 4 × 4-foot White piece, when an employee searches for a 4 × 4-foot White job, the piece should appear as an exact match.

## Test 6: Reuse a leftover
Given an available 5 × 4-foot piece and a 4 × 4-foot job, when the employee confirms the cut, the original piece should be consumed and a new 1 × 4-foot piece should be created, assuming that is the actual cutting layout.

## Test 7: Prevent wrong material
Given a job requires White material, the system should not select a Black material piece unless an authorized user explicitly changes the requirement.

## Test 8: Prevent insufficient stock
Given a piece is smaller than the requested job, the system must not allow that piece to be used.

## Test 9: Machine compatibility
Given a machine does not support a material type or width, the system must prevent that machine from being selected for the job.

## Test 10: Edit a job
Given a saved printing job is edited, the system must reverse the previous stock movement and apply the corrected movement safely.

## Test 11: Cancel a job
Given a printing job is cancelled, the system must restore the relevant stock and update leftover records without losing history.

## Test 12: Change pricing
Given the admin changes the printing rate, new jobs should use the new applicable rate while old jobs retain their saved rate.

## Test 13: Permissions
Given an employee does not have permission to change pricing, the backend must reject the employee's attempt to change it.

## Test 14: Prevent double usage
Given two employees try to reserve the same leftover piece, only one valid reservation should succeed.

## Test 15: Reports
Given printing records and payments exist, daily and monthly reports must show the correct totals.

---

# 30. FINAL PRODUCT VISION

FlexPrint Manager should become a complete but easy-to-use management website for a flex printing shop.

The most important workflow is:

1. Admin adds rolls and machines.
2. Employee receives a customer printing request.
3. Employee enters the required dimensions.
4. System searches reusable leftover inventory first.
5. If a suitable leftover exists, employee uses it.
6. If no suitable leftover exists, employee selects a compatible new roll.
7. System calculates the cutting layout and printing charge.
8. Employee confirms the actual cut.
9. System updates stock and saves new leftover pieces.
10. Admin can monitor the complete business through reports and settings.

The application must be flexible enough to support:
- White and Black material.
- More material types in the future.
- Normal and premium quality categories.
- Different roll widths and lengths.
- Feet and inches.
- Per-foot and per-square-foot pricing.
- One or multiple machines.
- One or multiple administrators.
- Managers and employees.
- Reusable leftover inventory.
- Customer billing and payments.
- Business reports.

**Final development principle:** Keep the employee experience simple, keep the admin experience configurable, and keep every material movement traceable.

The system's most important responsibility is to maintain accurate stock, especially the dimensions and history of reusable leftover flex pieces.
