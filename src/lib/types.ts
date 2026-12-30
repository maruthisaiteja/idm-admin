export type Role = "ADMIN" | "FOUNDER" | "MANAGER" | "EMPLOYEE";

export const ROLES: Role[] = ["ADMIN", "FOUNDER", "MANAGER", "EMPLOYEE"];

export type PermissionKey =
  | "attendance.self"
  | "attendance.view_all"
  | "attendance.override"
  | "holidays.manage"
  | "leaves.apply"
  | "leaves.approve"
  | "employees.view_directory"
  | "employees.manage"
  | "employees.view_salary"
  | "clients.view"
  | "clients.manage"
  | "quotations.view"
  | "quotations.manage"
  | "invoices.view"
  | "invoices.manage"
  | "payments.record"
  | "whatsapp.view"
  | "whatsapp.send"
  | "whatsapp.automations"
  | "reports.view"
  | "admin.settings"
  | "admin.audit_logs";

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  group: string;
  description: string;
}

export const PERMISSION_DEFINITIONS: PermissionMeta[] = [
  { key: "attendance.self", label: "Mark Own Attendance", group: "Attendance", description: "Check in & check out for the current day and view personal calendar." },
  { key: "attendance.view_all", label: "View Team Attendance", group: "Attendance", description: "Monitor live daily & monthly attendance register for all employees." },
  { key: "attendance.override", label: "Override Attendance", group: "Attendance", description: "Manually adjust attendance dates and approve regularization requests." },
  { key: "holidays.manage", label: "Manage Custom Holidays", group: "Attendance", description: "Declare, edit, or delete company and custom holidays." },
  { key: "leaves.apply", label: "Apply for Leave", group: "Leaves", description: "Submit formal leave requests and view personal balances." },
  { key: "leaves.approve", label: "Approve / Reject Leaves", group: "Leaves", description: "Review, approve, or reject employee leave applications." },
  { key: "employees.view_directory", label: "View Employee Directory", group: "People", description: "Browse team profiles, designations, and contact info." },
  { key: "employees.manage", label: "Manage Employees", group: "People", description: "Add new staff, edit roles, departments, and deactivate accounts." },
  { key: "employees.view_salary", label: "View Compensation", group: "People", description: "View and update monthly salary figures on employee profiles." },
  { key: "clients.view", label: "View Clients", group: "Clients & CRM", description: "Access client accounts, retainers, and renewal schedules." },
  { key: "clients.manage", label: "Manage Clients", group: "Clients & CRM", description: "Create, update, pause, or archive client records." },
  { key: "quotations.view", label: "View Quotations", group: "Quotations", description: "View client proposals, quotations, and package templates." },
  { key: "quotations.manage", label: "Create & Convert Quotations", group: "Quotations", description: "Create proposals, edit templates, and convert quotations to invoices." },
  { key: "invoices.view", label: "View Invoices", group: "Finance", description: "View client invoices, balances, and payment history." },
  { key: "invoices.manage", label: "Create & Edit Invoices", group: "Finance", description: "Issue new invoices, edit drafts, and cancel invoices." },
  { key: "payments.record", label: "Record Payments", group: "Finance", description: "Log UPI, NEFT, bank transfer, or cash collections against invoices." },
  { key: "whatsapp.view", label: "View WhatsApp Logs", group: "WhatsApp", description: "Inspect reminder queues, templates, and delivery logs." },
  { key: "whatsapp.send", label: "Send Reminders", group: "WhatsApp", description: "Send manual 1-to-1 or bulk WhatsApp payment reminders." },
  { key: "whatsapp.automations", label: "Manage Automations", group: "WhatsApp", description: "Configure templates, trigger rules, and run automation cycles." },
  { key: "reports.view", label: "View Reports & Analytics", group: "Analytics", description: "Generate dynamic filtered reports across finance, attendance, and leaves." },
  { key: "admin.settings", label: "Company & Policy Settings", group: "Administration", description: "Edit company details, shifts, leave quotas, and RBAC." },
  { key: "admin.audit_logs", label: "View Audit Logs", group: "Administration", description: "Inspect security trail of logins, approvals, and financial changes." },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<Exclude<Role, "ADMIN">, Record<PermissionKey, boolean>> = {
  FOUNDER: {
    "attendance.self": false,
    "attendance.view_all": true,
    "attendance.override": true,
    "holidays.manage": true,
    "leaves.apply": false,
    "leaves.approve": true,
    "employees.view_directory": true,
    "employees.manage": true,
    "employees.view_salary": true,
    "clients.view": true,
    "clients.manage": true,
    "quotations.view": true,
    "quotations.manage": true,
    "invoices.view": true,
    "invoices.manage": true,
    "payments.record": true,
    "whatsapp.view": true,
    "whatsapp.send": true,
    "whatsapp.automations": true,
    "reports.view": true,
    "admin.settings": false,
    "admin.audit_logs": true,
  },
  MANAGER: {
    "attendance.self": true,
    "attendance.view_all": true,
    "attendance.override": true,
    "holidays.manage": false,
    "leaves.apply": true,
    "leaves.approve": true,
    "employees.view_directory": true,
    "employees.manage": false,
    "employees.view_salary": false,
    "clients.view": true,
    "clients.manage": true,
    "quotations.view": true,
    "quotations.manage": true,
    "invoices.view": true,
    "invoices.manage": true,
    "payments.record": true,
    "whatsapp.view": true,
    "whatsapp.send": true,
    "whatsapp.automations": false,
    "reports.view": true,
    "admin.settings": false,
    "admin.audit_logs": false,
  },
  EMPLOYEE: {
    "attendance.self": true,
    "attendance.view_all": false,
    "attendance.override": false,
    "holidays.manage": false,
    "leaves.apply": true,
    "leaves.approve": false,
    "employees.view_directory": true,
    "employees.manage": false,
    "employees.view_salary": false,
    "clients.view": false,
    "clients.manage": false,
    "quotations.view": false,
    "quotations.manage": false,
    "invoices.view": false,
    "invoices.manage": false,
    "payments.record": false,
    "whatsapp.view": false,
    "whatsapp.send": false,
    "whatsapp.automations": false,
    "reports.view": false,
    "admin.settings": false,
    "admin.audit_logs": false,
  },
};

export type AttendanceStatus =
  | "PRESENT"
  | "LATE"
  | "HALF_DAY"
  | "ON_LEAVE"
  | "ABSENT"
  | "HOLIDAY"
  | "WEEK_OFF";

export type WorkMode = "OFFICE" | "WFH" | "CLIENT_SITE";

export type LeaveType = "CL" | "SL" | "EL" | "WFH" | "COMP_OFF" | "LOP";

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  CL: "Casual Leave",
  SL: "Sick Leave",
  EL: "Earned Leave",
  WFH: "Work From Home",
  COMP_OFF: "Compensatory Off",
  LOP: "Loss of Pay",
};

export const LEAVE_TYPE_SHORT: Record<LeaveType, string> = {
  CL: "CL",
  SL: "SL",
  EL: "EL",
  WFH: "WFH",
  COMP_OFF: "CO",
  LOP: "LOP",
};

export type DayType = "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF";
export type ReasonCategory = "PERSONAL" | "MEDICAL" | "FAMILY" | "EMERGENCY" | "WORK_REMOTE" | "OTHER";
export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export type InvoiceStatus = "DRAFT" | "SENT" | "PARTIAL" | "PAID" | "OVERDUE" | "CANCELLED";
export type PaymentMethod = "UPI" | "NEFT_RTGS" | "BANK_TRANSFER" | "CARD" | "CASH" | "CHEQUE";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  UPI: "UPI Transfer",
  NEFT_RTGS: "NEFT / RTGS",
  BANK_TRANSFER: "IMPS / Bank Transfer",
  CARD: "Corporate Card",
  CASH: "Cash",
  CHEQUE: "Cheque",
};

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "System Admin",
  FOUNDER: "Founder",
  MANAGER: "Manager",
  EMPLOYEE: "Employee",
};

export const SERVICE_CATALOG = [
  "Search Engine Optimization (SEO)",
  "Local SEO & GMB Optimization",
  "Google Ads (PPC)",
  "Meta Ads (Instagram & Facebook)",
  "Social Media Marketing",
  "Social Media Management",
  "Content Marketing",
  "Web Design & Development",
  "Mobile App Development",
  "Software, CRM & ERP",
  "AI & Workflow Automation",
  "Branding & Video Production",
];

export const CLIENT_CATEGORIES = [
  "Healthcare",
  "Real Estate",
  "Retail & Commerce",
  "Technology & Services",
  "Hospitality & Food",
  "Education",
];

export const DEPARTMENTS = [
  "Leadership",
  "SEO & Local Search",
  "Social Media & Content",
  "Video & Creative",
  "Operations & Support",
  "Engineering & AI",
  "Administration",
];
