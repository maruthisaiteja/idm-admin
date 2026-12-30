import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_DEFINITIONS } from "../src/lib/types";
import { getCurrentYearIST, getTodayISTKey } from "../src/lib/time";

const prisma = new PrismaClient();

function makeDateKey(monthKey: string, dueDay: number | null): string {
  const [y, m] = monthKey.split("-").map(Number);
  const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const clamped = dueDay && dueDay >= 1 ? Math.min(dueDay, maxDay) : 15;
  return `${monthKey}-${String(clamped).padStart(2, "0")}`;
}

function extractLocationFromName(name: string): string | null {
  const n = name.toLowerCase();
  if (n.includes("kothur")) return "Kothur";
  if (n.includes("shamshabad")) return "Shamshabad";
  if (n.includes("shadnagar")) return "Shadnagar";
  if (n.includes("tanuku")) return "Tanuku";
  if (n.includes("vijayawada")) return "Vijayawada";
  if (n.includes("guntur")) return "Guntur";
  if (n.includes("kondapur")) return "Kondapur";
  if (n.includes("champapet")) return "Champapet";
  if (n.includes("hyderabad")) return "Hyderabad";
  return null;
}

function guessCategory(name: string): string {
  const n = name.toLowerCase();
  if (/dental|hospital|skin|fertility|respiheal|foot relax|sudanta|sudantha/.test(n)) return "Healthcare";
  if (/real estate|projects|groups|township|valley|heights|infra|build care/.test(n)) return "Real Estate";
  if (/car|rental|travels|travells|cabs|tempo|bike|drive|hotel|banquet|cake|cater|catters|biryani/.test(n))
    return "Hospitality & Food";
  if (/academy|acadamy|training|school|spoken|english/.test(n)) return "Education";
  if (/software|tech|cctv|security|detective|police|ev charging|plug&go|ro systems|polymers|packers|packer|clearing/.test(n))
    return "Technology & Services";
  return "Retail & Commerce";
}

interface RealClientSpec {
  key: string;
  name: string;
  phone: string;
  alternatePhone?: string;
  dueDay?: number;
  services: string[];
  monthlyRetainer: number;
  category?: string;
}

interface RealInvoiceSpec {
  clientKey: string;
  monthKey: string; // "2026-11" or "2026-12"
  dueDate?: string;
  dueDay?: number;
  service: string;
  total: number;
  paid: number;
  notes?: string;
}

async function main() {
  console.log("Seeding IDM Smart Tech ERP with CLEAN REAL DATA (zero duplicates)...");
  const today = getTodayISTKey();
  const currentYear = getCurrentYearIST();
  const passwordHash = await bcrypt.hash("Idm@2026", 12);

  // 1. Company Settings
  await prisma.companySettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      companyName: "IDM Smart Tech",
      tagline: "AI-Powered Digital Growth Agency",
      email: "info@idmsmarttech.com",
      phone: "+91 8519837818",
      whatsappNumber: "+91 8519837818",
      address:
        "First Floor, 23-98/A, beside Sri Sai Jyothsna Mess, Madhura Nagar, Shamshabad, Hyderabad, Telangana 501218, India",
      website: "https://www.idmsmarttech.com",
      gstin: "36AABCI4829M1Z5",
      pan: "AABCI4829M",
      bankName: "HDFC Bank Ltd",
      bankAccountNumber: "50200074829104",
      bankIfsc: "HDFC0001842",
      upiId: "idmsmarttech@hdfcbank",
      invoicePrefix: "IDM/2026-27/",
      defaultGstRate: 0,
      officeStartTime: "09:30",
      officeEndTime: "18:30",
      gracePeriodMins: 15,
      halfDayHours: 4.5,
      fullDayHours: 8.0,
      weeklyOffDaysJson: "[0]",
      alternateSaturdayOff: false,
      annualCL: 12,
      annualSL: 10,
      annualEL: 15,
      annualWFH: 12,
      whatsappProvider: "SIMULATION",
      whatsappAutoEnabled: true,
    },
  });

  // 2. Role Permissions Matrix (Founders do NOT apply for leave or mark self attendance)
  for (const role of ["FOUNDER", "MANAGER", "EMPLOYEE"] as const) {
    for (const def of PERMISSION_DEFINITIONS) {
      const allowed = DEFAULT_ROLE_PERMISSIONS[role][def.key];
      await prisma.rolePermission.upsert({
        where: { role_permissionKey: { role, permissionKey: def.key } },
        update: { allowed },
        create: { role, permissionKey: def.key, allowed },
      });
    }
  }

  // 3. Real Team & Leadership (merged from idm/src/data/team.ts + Excel SALARYS sheet)
  const usersData = [
    {
      empCode: "IDM-000",
      name: "System Administrator",
      email: "admin@idmsmarttech.com",
      phone: "+91 8519837818",
      role: "ADMIN",
      designation: "ERP & Security Administrator",
      department: "Administration",
      bio: "Manages ERP configuration, dynamic permissions, holidays, gateways, and security audit trail.",
      avatarUrl: null,
      joiningDate: "2022-01-10",
      monthlySalary: null,
      skills: ["ERP Security", "RBAC", "Compliance"],
    },
    {
      empCode: "IDM-001",
      name: "Raghavendra Goud",
      email: "raghavendra@idmsmarttech.com",
      phone: "+91 8519837818",
      role: "FOUNDER",
      designation: "Founder & Lead Strategist",
      department: "Leadership",
      bio: "Pioneered IDM Smart Tech's performance-first growth framework across SEO, Ads, Web, and AI automation.",
      avatarUrl: "/team/raghavendra.jpeg",
      joiningDate: "2018-04-01",
      monthlySalary: null,
      skills: ["Growth Strategy", "Digital Marketing", "AI Systems", "Client Leadership"],
    },
    {
      empCode: "IDM-002",
      name: "Bantaram Sanvika",
      email: "sanvika@idmsmarttech.com",
      phone: "+91 8519837819",
      role: "FOUNDER",
      designation: "Co-Founder & GMB SEO Specialist",
      department: "Leadership",
      bio: "7+ years helping business owners dominate Google Business Profiles, Local Map Pack rankings, and organic leads.",
      avatarUrl: "/team/sanvika.png",
      joiningDate: "2019-06-15",
      monthlySalary: null,
      skills: ["Local SEO", "GMB Optimization", "Map Pack Strategy", "Lead Generation"],
    },
    {
      empCode: "IDM-003",
      name: "Dhanalakshmi",
      email: "dhanalakshmi@idmsmarttech.com",
      phone: "+91 9848011203",
      role: "MANAGER",
      designation: "Operations & Social Media Manager",
      department: "Social Media & Content",
      bio: "Leads daily agency delivery, social media strategy across Meta, LinkedIn, and Instagram, and client operations.",
      avatarUrl: "/team/dhanalakshmi.png",
      joiningDate: "2021-03-08",
      monthlySalary: null,
      skills: ["Team Operations", "Meta Ads", "Instagram Growth", "Client Relations"],
    },
    {
      empCode: "IDM-004",
      name: "Rahul Rathod",
      email: "rahul@idmsmarttech.com",
      phone: null,
      role: "EMPLOYEE",
      designation: "Content Creator",
      department: "Social Media & Content",
      bio: "Creates high-converting copy, reels scripts, and content supporting client growth campaigns.",
      avatarUrl: "/team/rahul.png",
      joiningDate: "2023-09-11",
      monthlySalary: 15000,
      skills: ["Copywriting", "Scriptwriting", "Brand Voice"],
    },
    {
      empCode: "IDM-005",
      name: "Gurram Sravani",
      email: "sravani@idmsmarttech.com",
      phone: null,
      role: "EMPLOYEE",
      designation: "Local SEO Expert",
      department: "SEO & Local Search",
      bio: "Helps businesses rank higher on Google Maps and local search results, driving direct calls and visits.",
      avatarUrl: "/team/sravani.jpeg",
      joiningDate: "2022-07-04",
      monthlySalary: 15000,
      skills: ["Google Maps SEO", "Citations", "Review Strategy"],
    },
    {
      empCode: "IDM-006",
      name: "Nuthkki Triveni",
      email: "triveni@idmsmarttech.com",
      phone: null,
      role: "EMPLOYEE",
      designation: "SEO Executive",
      department: "SEO & Local Search",
      bio: "Optimizes client websites with on-page and technical SEO architecture to grow keyword rankings.",
      avatarUrl: "/team/triveni.jpeg",
      joiningDate: "2023-01-16",
      monthlySalary: 15000,
      skills: ["On-Page SEO", "Keyword Research", "Search Console"],
    },
    {
      empCode: "IDM-007",
      name: "Bojja Sri Lekha",
      email: "lekha@idmsmarttech.com",
      phone: null,
      role: "EMPLOYEE",
      designation: "Supportive Executive",
      department: "Operations & Support",
      bio: "Coordinates client onboarding, SEO campaign reporting, and competitor tracking.",
      avatarUrl: "/team/lekha.jpeg",
      joiningDate: "2023-05-22",
      monthlySalary: 15000,
      skills: ["Client Reporting", "SEMrush", "Campaign Support"],
    },
    {
      empCode: "IDM-008",
      name: "Pradeep Goud",
      email: "pradeep@idmsmarttech.com",
      phone: null,
      role: "EMPLOYEE",
      designation: "Professional Video Editor",
      department: "Video & Creative",
      bio: "Transforms raw footage into cinematic social reels, ad creatives, and brand videos.",
      avatarUrl: "/team/pradeep.png",
      joiningDate: "2022-11-01",
      monthlySalary: 15000,
      skills: ["Premiere Pro", "After Effects", "Motion Reels"],
    },
    {
      empCode: "IDM-009",
      name: "Anand",
      email: "anand@idmsmarttech.com",
      phone: null,
      role: "EMPLOYEE",
      designation: "SEO Expert",
      department: "SEO & Local Search",
      bio: "Specializes in technical SEO, schema modeling, site speed optimization, and analytics.",
      avatarUrl: "/team/anand.png",
      joiningDate: "2021-10-18",
      monthlySalary: 6000,
      skills: ["Technical SEO", "Schema Markup", "GA4", "Core Web Vitals"],
    },
    {
      empCode: "IDM-010",
      name: "Karnakar",
      email: "karnakar@idmsmarttech.com",
      phone: null,
      role: "EMPLOYEE",
      designation: "Digital Marketing Executive",
      department: "Operations & Support",
      bio: "Team member listed on IDM Smart Tech payroll roster.",
      avatarUrl: null,
      joiningDate: "2026-11-01",
      monthlySalary: null,
      skills: ["Digital Marketing"],
    },
    {
      empCode: "IDM-011",
      name: "Nikitha",
      email: "nikitha@idmsmarttech.com",
      phone: null,
      role: "EMPLOYEE",
      designation: "Digital Marketing Executive",
      department: "Operations & Support",
      bio: "Team member listed on IDM Smart Tech payroll roster.",
      avatarUrl: null,
      joiningDate: "2026-11-01",
      monthlySalary: null,
      skills: ["Digital Marketing"],
    },
  ];

  const userIds = new Map<string, string>();
  for (const u of usersData) {
    const rec = await prisma.user.create({
      data: {
        empCode: u.empCode,
        name: u.name,
        email: u.email,
        phone: u.phone,
        whatsappPhone: u.phone,
        passwordHash,
        role: u.role,
        designation: u.designation,
        department: u.department,
        bio: u.bio,
        avatarUrl: u.avatarUrl,
        joiningDate: u.joiningDate,
        employmentType: "FULL_TIME",
        workLocation: "Shamshabad, Hyderabad",
        monthlySalary: u.monthlySalary,
        skillsJson: JSON.stringify(u.skills),
        isActive: true,
      },
    });
    userIds.set(u.empCode, rec.id);
  }

  const raghuId = userIds.get("IDM-001")!;
  const dhanaId = userIds.get("IDM-003")!;
  await prisma.user.update({ where: { id: dhanaId }, data: { reportingManagerId: raghuId } });
  for (const code of ["IDM-004", "IDM-005", "IDM-006", "IDM-007", "IDM-008", "IDM-009", "IDM-010", "IDM-011"]) {
    await prisma.user.update({ where: { id: userIds.get(code)! }, data: { reportingManagerId: dhanaId } });
  }

  // 4. Leave Balances ONLY for EMPLOYEE & MANAGER (NEVER for FOUNDER or ADMIN!)
  const defaultBalances = [
    { leaveType: "CL", allocated: 12 },
    { leaveType: "SL", allocated: 10 },
    { leaveType: "EL", allocated: 15 },
    { leaveType: "WFH", allocated: 12 },
    { leaveType: "COMP_OFF", allocated: 0 },
    { leaveType: "LOP", allocated: 0 },
  ];

  for (const u of usersData) {
    if (u.role === "ADMIN" || u.role === "FOUNDER") continue;
    const uid = userIds.get(u.empCode)!;
    for (const yr of [currentYear, currentYear + 1]) {
      for (const bal of defaultBalances) {
        await prisma.leaveBalance.create({
          data: { userId: uid, year: yr, leaveType: bal.leaveType, allocated: bal.allocated, used: 0 },
        });
      }
    }
  }

  // 5. Real Salaries (SALARYS sheet — November 2026 ONLY, exact Paid/Due states!)
  const novSalaries: Array<{ empCode: string; base: number; paid: number; status: "PAID" | "PENDING"; notes?: string }> = [
    { empCode: "IDM-004", base: 15000, paid: 0, status: "PENDING", notes: "Unpaid in SALARYS sheet (November)" },
    { empCode: "IDM-005", base: 15000, paid: 15000, status: "PAID", notes: "Marked DONE in SALARYS sheet (November)" },
    { empCode: "IDM-006", base: 15000, paid: 15000, status: "PAID", notes: "Marked DONE in SALARYS sheet (November)" },
    { empCode: "IDM-007", base: 15000, paid: 15000, status: "PAID", notes: "Marked DONE in SALARYS sheet (November)" },
    { empCode: "IDM-008", base: 15000, paid: 15000, status: "PAID", notes: "Marked DONE in SALARYS sheet (November)" },
    { empCode: "IDM-009", base: 6000, paid: 6000, status: "PAID", notes: "Marked DONE in SALARYS sheet (November)" },
    { empCode: "IDM-010", base: 0, paid: 0, status: "PENDING", notes: "Salary amount pending entry" },
    { empCode: "IDM-011", base: 0, paid: 0, status: "PENDING", notes: "Salary amount pending entry" },
  ];
  for (const sal of novSalaries) {
    await prisma.salaryRecord.create({
      data: {
        userId: userIds.get(sal.empCode)!,
        monthKey: "2026-11",
        baseSalary: sal.base,
        paidAmount: sal.paid,
        dueAmount: Math.max(0, sal.base - sal.paid),
        status: sal.status,
        paidDate: sal.status === "PAID" ? "2026-11-30" : null,
        paymentMethod: sal.status === "PAID" ? "BANK_TRANSFER" : null,
        notes: sal.notes || null,
      },
    });
  }

  // 5b. Real Office Overhead Expenses (SALARYS sheet — November 2026 ONLY, zero fabricated Dec duplicates!)
  await prisma.officeExpense.createMany({
    data: [
      { monthKey: "2026-11", category: "RENT", title: "IDM Smart Tech Office Rent", amount: 25000, status: "PAID", notes: "Shamshabad office monthly rent (SALARYS sheet)" },
      { monthKey: "2026-11", category: "UTILITY", title: "Office Utility Bills", amount: 1831, status: "PAID", notes: "Electricity & office utilities (SALARYS sheet)" },
    ],
  });

  // 6. Official 2026 & Early 2027 Indian & Telangana Holidays
  const holidaysData = [
    { dateKey: "2026-01-01", name: "New Year's Day", type: "COMPANY", description: "Annual studio holiday" },
    { dateKey: "2026-01-14", name: "Bhogi / Makar Sankranti", type: "REGIONAL", description: "Telangana harvest festival" },
    { dateKey: "2026-01-26", name: "Republic Day", type: "NATIONAL", description: "National public holiday" },
    { dateKey: "2026-03-04", name: "Holi", type: "REGIONAL", description: "Festival of colours" },
    { dateKey: "2026-03-19", name: "Ugadi", type: "REGIONAL", description: "Telugu New Year" },
    { dateKey: "2026-03-21", name: "Eid-ul-Fitr (Ramzan)", type: "NATIONAL", description: "Public holiday" },
    { dateKey: "2026-04-03", name: "Good Friday", type: "NATIONAL", description: "Public holiday" },
    { dateKey: "2026-06-02", name: "Telangana Formation Day", type: "REGIONAL", description: "Telangana State holiday" },
    { dateKey: "2026-08-15", name: "Independence Day", type: "NATIONAL", description: "National public holiday" },
    { dateKey: "2026-09-14", name: "Ganesh Chaturthi", type: "REGIONAL", description: "Vinayaka Chavithi" },
    { dateKey: "2026-10-02", name: "Gandhi Jayanti", type: "NATIONAL", description: "National public holiday" },
    { dateKey: "2026-10-20", name: "Dussehra (Vijaya Dashami)", type: "REGIONAL", description: "Telangana major festival" },
    { dateKey: "2026-11-08", name: "Diwali (Deepavali)", type: "NATIONAL", description: "Festival of lights" },
    { dateKey: "2026-12-25", name: "Christmas Day", type: "NATIONAL", description: "National public holiday" },
    { dateKey: "2027-01-01", name: "New Year's Day", type: "COMPANY", description: "Annual studio holiday" },
    { dateKey: "2027-01-14", name: "Bhogi / Makar Sankranti", type: "REGIONAL", description: "Telangana harvest festival" },
    { dateKey: "2027-01-26", name: "Republic Day", type: "NATIONAL", description: "National public holiday" },
    { dateKey: "2027-03-22", name: "Holi", type: "REGIONAL", description: "Festival of colours" },
    { dateKey: "2027-04-07", name: "Ugadi", type: "REGIONAL", description: "Telugu New Year" },
  ];
  for (const h of holidaysData) {
    await prisma.holiday.create({ data: { ...h, isActive: true, createdByName: "System" } });
  }

  // 7. Deduplicated Real Clients from Excel (NVO + DEC + google ads meta ads) — 74 unique businesses
  const realClients: RealClientSpec[] = [
    { key: "7hills", name: "7Hills Tattoz", phone: "90007 98998", dueDay: 13, services: ["SEO"], monthlyRetainer: 3500 },
    { key: "dhanalakshmi_nets", name: "Dhana Lakshmi Safety Nets", phone: "72050 44860", dueDay: 11, services: ["SEO"], monthlyRetainer: 10000 },
    { key: "dhruva", name: "Dhruva Electrical Service", phone: "98665 49977", dueDay: 11, services: ["SEO"], monthlyRetainer: 4000 },
    { key: "krishna_sai_dental", name: "Krishna Sai Dental", phone: "97031 16666", dueDay: 5, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "power_rmc_kothur", name: "Power RMC Kothur", phone: "", dueDay: undefined, services: ["SEO"], monthlyRetainer: 0, category: "Real Estate" },
    { key: "power_rmc_shamshabad", name: "Power RMC Shamshabad", phone: "", dueDay: undefined, services: ["SEO"], monthlyRetainer: 0, category: "Real Estate" },
    { key: "power_rmc_shadnagar", name: "Power RMC Shadnagar", phone: "", dueDay: undefined, services: ["SEO"], monthlyRetainer: 0, category: "Real Estate" },
    { key: "royal_sofa", name: "Royal Sofa", phone: "99125 72422", alternatePhone: "63059 66736", dueDay: 17, services: ["SEO", "Meta Ads", "Google Ads"], monthlyRetainer: 10000 },
    { key: "sri_amma_packers", name: "Sri Amma Packers and Movers", phone: "91602 23174", dueDay: 19, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "tanvi_mobiles", name: "Tanvi Mobiles", phone: "98566 69993", dueDay: 5, services: ["SEO", "Meta Ads"], monthlyRetainer: 20000 },
    { key: "true_eye_hyd", name: "True Eye Detective Hyderabad", phone: "77806 81218", dueDay: 8, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "walki_talki", name: "Walki Talki", phone: "80085 25633", dueDay: 20, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "cash_counting", name: "Cash Counting Machine", phone: "96766 18878", dueDay: 16, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "pcc_academy", name: "PCC Academy & Training", phone: "98487 24867", alternatePhone: "99499 48994", dueDay: 1, services: ["SEO"], monthlyRetainer: 2500, category: "Education" },
    { key: "prasad_cell_care", name: "Prasad Cell Care", phone: "98487 24867", alternatePhone: "99499 48994", dueDay: 1, services: ["SEO"], monthlyRetainer: 2500 },
    { key: "cake_xpress", name: "Cake Xpress", phone: "99491 12258", alternatePhone: "92465 86149", dueDay: 27, services: ["SEO", "Meta Ads"], monthlyRetainer: 5000 },
    { key: "corlira", name: "Cor-Lira Security & CCTV", phone: "93930 01919", dueDay: 26, services: ["SEO", "Meta Ads", "Google Ads"], monthlyRetainer: 10000 },
    { key: "kr_packers", name: "KR Packers and Movers", phone: "90354 87578", dueDay: 30, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "respiheal", name: "Respiheal", phone: "80087 21234", dueDay: 22, services: ["SEO"], monthlyRetainer: 8000 },
    { key: "rs_chimney", name: "RS Chimney", phone: "99639 08179", dueDay: 11, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "vihar_tanuku", name: "Vihari Car Travels (Tanuku)", phone: "81066 66295", dueDay: 29, services: ["SEO"], monthlyRetainer: 9999 },
    { key: "aim_software", name: "AIM Software Technology", phone: "97000 29913", dueDay: 23, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "as_home_hyd", name: "AS Home Appliances Services", phone: "89777 99189", dueDay: 11, services: ["SEO", "Google Ads"], monthlyRetainer: 5000 },
    { key: "bezawada_cars", name: "Bezawada Car Rentals", phone: "93930 93095", dueDay: 9, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "journey_wheels", name: "Journey Wheels", phone: "81064 54599", dueDay: 17, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "mallikarjuna_cabs", name: "Mallikarjuna Cabs", phone: "82470 19130", dueDay: 17, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "n_caterers", name: "N Caterers", phone: "92465 86149", dueDay: 27, services: ["SEO"], monthlyRetainer: 4500, category: "Hospitality & Food" },
    { key: "sneha_groups", name: "Sneha Groups", phone: "98804 03657", dueDay: 24, services: ["SEO"], monthlyRetainer: 6000 },
    { key: "vmobi_tech", name: "Vmobi Tec", phone: "97001 99110", dueDay: 5, services: ["SEO"], monthlyRetainer: 20000 },
    { key: "yes_drive", name: "Yes Drive Cars", phone: "86888 88843", dueDay: 17, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "neo_skin", name: "Neo Skin Care (Kondapur)", phone: "90003 35646", dueDay: 5, services: ["SEO", "Google Ads"], monthlyRetainer: 22000 },
    { key: "sudantha", name: "Sudantha Dental Care", phone: "95812 30979", dueDay: 9, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "wow_branding", name: "Wow Branding", phone: "73011 16222", dueDay: 5, services: ["SEO", "Google Ads"], monthlyRetainer: 6999 },
    { key: "sravani_washing", name: "Sravani Washing Machine Service", phone: "90107 46929", dueDay: 30, services: ["SEO"], monthlyRetainer: 16000 },
    { key: "hotel_aiva", name: "Hotel Aiva", phone: "98608 95646", dueDay: 5, services: ["SEO"], monthlyRetainer: 9999 },
    { key: "hkd_cleaning", name: "HKD Home Cleaning Services", phone: "90143 45651", dueDay: 9, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "baswa_sai", name: "Baswa Saikiran", phone: "99513 21303", dueDay: 30, services: ["SEO"], monthlyRetainer: 6000 },
    { key: "bvsn_murthy", name: "BVSN Murthy", phone: "99513 21303", dueDay: 30, services: ["SEO"], monthlyRetainer: 6000 },
    { key: "true_eye_vja", name: "True Eye Detective Vijayawada", phone: "77806 81218", dueDay: 8, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "private_police", name: "Private Police Detective Agency", phone: "77806 81218", dueDay: 8, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "build_care", name: "Build Care Water Proofing", phone: "", dueDay: undefined, services: ["SEO"], monthlyRetainer: 0, category: "Real Estate" },
    { key: "raymond", name: "Raymond", phone: "", dueDay: undefined, services: ["SEO"], monthlyRetainer: 15000 },
    { key: "sg_packers", name: "SG Packers and Movers", phone: "98482 53311", dueDay: 27, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "aruna_studio", name: "Aruna Studio Champapet", phone: "88855 49988", dueDay: 2, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "whisper_vintage", name: "Whisper Vintage", phone: "77024 46914", dueDay: 5, services: ["SEO"], monthlyRetainer: 7000 },
    { key: "plug_go_ev", name: "Plug&Go EV Charging Station", phone: "", dueDay: undefined, services: ["SEO"], monthlyRetainer: 0 },
    { key: "insidesz", name: "Insidesz Saplings", phone: "63041 49548", dueDay: 10, services: ["SEO", "Meta Ads"], monthlyRetainer: 12000 },
    { key: "havyukth_bike", name: "Havyukth Bike Rental", phone: "90142 31156", dueDay: 10, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "giftow", name: "Giftow - Gifts for All Occasions", phone: "79977 58888", dueDay: 18, services: ["SEO"], monthlyRetainer: 6000 },
    { key: "fortune_real_estate", name: "Fortune Real Estate", phone: "91778 87748", dueDay: 18, services: ["SEO"], monthlyRetainer: 9999 },
    { key: "vihaa_banquets", name: "Vihaa Elite Banquets", phone: "83409 49596", dueDay: 28, services: ["SEO"], monthlyRetainer: 9999 },
    { key: "karthikaya_family", name: "Karthikaya Family", phone: "79890 51303", dueDay: 28, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "ss_cooling", name: "SS Experts Cooling Solutions", phone: "99082 81232", dueDay: 28, services: ["SEO"], monthlyRetainer: 9999 },
    { key: "jagan_septic", name: "Jagan Septic Tank Cleaning", phone: "90923 79099", dueDay: 28, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "aayansh_septic", name: "Aayansh Septic Tank Cleaning", phone: "80087 09614", dueDay: 28, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "as_home_guntur", name: "AS Home Appliances Services (Guntur)", phone: "88977 77943", alternatePhone: "89777 99189", dueDay: 16, services: ["SEO", "Meta Ads", "Google Ads"], monthlyRetainer: 5000 },
    { key: "tempo_bazaar", name: "Tempo Traveller Rent - Travels Bazaar", phone: "90717 15566", dueDay: 28, services: ["SEO"], monthlyRetainer: 7000 },
    { key: "gsa_projects", name: "GSA Projects", phone: "88858 83349", dueDay: 1, services: ["SEO", "Social Media"], monthlyRetainer: 15000 },
    { key: "ravindra_fancy", name: "Ravindra Fancy Showroom", phone: "98855 63555", dueDay: 1, services: ["SEO"], monthlyRetainer: 4000 },
    { key: "shree_sai_customs", name: "Shree Sai Customs Clearing & Forwarding Agency", phone: "86869 77320", dueDay: 3, services: ["SEO"], monthlyRetainer: 25000 },
    { key: "apna_car", name: "Apna Car Rental", phone: "91008 12344", dueDay: undefined, services: ["SEO"], monthlyRetainer: 6000 },
    { key: "dolphin_ro", name: "Dolphin RO Systems", phone: "76610 28955", dueDay: 11, services: ["SEO"], monthlyRetainer: 20000 },
    { key: "vijay_cars", name: "Vijay Car Rentals", phone: "91114 42294", dueDay: 12, services: ["SEO"], monthlyRetainer: 5000 },
    { key: "visakha_polymers", name: "Visakha Polymers", phone: "90309 99699", dueDay: 15, services: ["SEO"], monthlyRetainer: 2500 },
    { key: "lakshya_preschool", name: "Lakshya Pre School", phone: "90309 99699", dueDay: 15, services: ["SEO"], monthlyRetainer: 2500, category: "Education" },
    { key: "maneo_salon", name: "Maneo Salon", phone: "80999 34464", dueDay: 15, services: ["SEO", "Meta Ads"], monthlyRetainer: 8000 },
    { key: "foot_relax", name: "Foot Relax", phone: "80999 34464", dueDay: 15, services: ["SEO"], monthlyRetainer: 8000 },
    { key: "sri_gayatri_pooja", name: "Sri Gayatri Pooja Stores (Old Shop)", phone: "81255 53309", dueDay: 15, services: ["SEO", "Website"], monthlyRetainer: 9999 },
    { key: "maharshi_english", name: "Maharshi Spoken English Training", phone: "82972 07881", dueDay: 15, services: ["SEO", "Website", "Meta Ads"], monthlyRetainer: 15000, category: "Education" },
    { key: "ultra_pest", name: "Ultra Pest Control", phone: "81791 03811", dueDay: 15, services: ["SEO"], monthlyRetainer: 6999 },
    { key: "glams_nail", name: "Glams Nail Art", phone: "90303 76710", dueDay: 28, services: ["SEO"], monthlyRetainer: 0 },
    { key: "origin_pest", name: "Origin Pest Solutions", phone: "95508 41222", dueDay: 18, services: ["Meta Ads"], monthlyRetainer: 0 },
    { key: "oamkareswara", name: "Oamkareswara Enterprises (Ciyan Township)", phone: "98481 48426", alternatePhone: "70362 81333", dueDay: 20, services: ["Social Media"], monthlyRetainer: 0, category: "Real Estate" },
    { key: "sonti_sand", name: "Sonti Sand Business", phone: "", dueDay: 18, services: ["Meta Ads"], monthlyRetainer: 5500, category: "Real Estate" },
  ];

  const clientIdByKey = new Map<string, string>();
  for (let i = 0; i < realClients.length; i++) {
    const c = realClients[i];
    const rec = await prisma.client.create({
      data: {
        clientCode: `CL-${String(i + 1).padStart(3, "0")}`,
        name: c.name,
        phone: c.phone || "Pending",
        alternatePhone: c.alternatePhone || null,
        whatsappNumber: c.phone || null,
        dueDay: c.dueDay ?? null,
        category: c.category || guessCategory(c.name),
        location: extractLocationFromName(c.name),
        servicesJson: JSON.stringify(c.services),
        billingCycle: "MONTHLY",
        monthlyRetainer: c.monthlyRetainer,
        status: "ACTIVE",
        accountManagerId: i % 2 === 0 ? raghuId : dhanaId,
        nextRenewalDate: c.dueDay ? makeDateKey("2027-01", c.dueDay) : null,
      },
    });
    clientIdByKey.set(c.key, rec.id);
  }

  // 8. Exact Real Invoices & Payments from NVO (Nov 2026), DEC (Dec 2026), & google ads meta ads
  const realInvoices: RealInvoiceSpec[] = [
    // --- NOVEMBER 2026 (NVO sheet) ---
    { clientKey: "7hills", monthKey: "2026-11", dueDay: 13, service: "SEO", total: 3500, paid: 3500 },
    { clientKey: "dhanalakshmi_nets", monthKey: "2026-11", dueDay: 11, service: "SEO", total: 10000, paid: 0 },
    { clientKey: "dhruva", monthKey: "2026-11", dueDay: 11, service: "SEO", total: 4000, paid: 4000 },
    { clientKey: "krishna_sai_dental", monthKey: "2026-11", dueDay: 5, service: "SEO", total: 6999, paid: 6999 },
    { clientKey: "royal_sofa", monthKey: "2026-11", dueDay: 17, service: "Meta Ads & SEO", total: 10000, paid: 0 },
    { clientKey: "sri_amma_packers", monthKey: "2026-11", dueDay: 19, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "walki_talki", monthKey: "2026-11", dueDay: 20, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "cash_counting", monthKey: "2026-11", dueDay: 16, service: "SEO", total: 5000, paid: 0 },
    { clientKey: "pcc_academy", monthKey: "2026-11", dueDay: 1, service: "SEO", total: 2500, paid: 2500 },
    { clientKey: "prasad_cell_care", monthKey: "2026-11", dueDay: 1, service: "SEO", total: 2500, paid: 2500 },
    { clientKey: "cake_xpress", monthKey: "2026-11", dueDay: 27, service: "SEO", total: 4500, paid: 0 },
    { clientKey: "corlira", monthKey: "2026-11", dueDay: 26, service: "SEO", total: 10000, paid: 10000 },
    { clientKey: "kr_packers", monthKey: "2026-11", dueDay: 30, service: "SEO", total: 9999, paid: 0 },
    { clientKey: "respiheal", monthKey: "2026-11", dueDay: 22, service: "SEO", total: 8000, paid: 0 },
    { clientKey: "rs_chimney", monthKey: "2026-11", dueDay: 11, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "vihar_tanuku", monthKey: "2026-11", dueDay: 29, service: "SEO", total: 16000, paid: 0 },
    { clientKey: "aim_software", monthKey: "2026-11", dueDay: 23, service: "SEO", total: 5000, paid: 5000, notes: "Settled combined with Dec ₹10,000 payment (2026-12-23)" },
    { clientKey: "as_home_hyd", monthKey: "2026-11", dueDay: 11, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "bezawada_cars", monthKey: "2026-11", dueDay: 9, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "journey_wheels", monthKey: "2026-11", dueDay: 17, service: "SEO", total: 20000, paid: 0, notes: "Excel sheet entry: 13,000 + 7,000" },
    { clientKey: "mallikarjuna_cabs", monthKey: "2026-11", dueDay: 17, service: "SEO", total: 5000, paid: 0 },
    { clientKey: "n_caterers", monthKey: "2026-11", dueDay: 27, service: "SEO", total: 4500, paid: 0 },
    { clientKey: "sneha_groups", monthKey: "2026-11", dueDay: 24, service: "SEO", total: 6000, paid: 6000 },
    { clientKey: "vmobi_tech", monthKey: "2026-11", dueDay: 5, service: "SEO", total: 20000, paid: 20000 },
    { clientKey: "yes_drive", monthKey: "2026-11", dueDay: 17, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "neo_skin", monthKey: "2026-11", dueDay: 9, service: "SEO", total: 6999, paid: 6999 },
    { clientKey: "sudantha", monthKey: "2026-11", dueDay: 9, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "wow_branding", monthKey: "2026-11", dueDay: 5, service: "SEO", total: 6999, paid: 6999 },
    { clientKey: "sravani_washing", monthKey: "2026-11", dueDay: 30, service: "SEO", total: 16000, paid: 0 },
    { clientKey: "hotel_aiva", monthKey: "2026-11", dueDay: 5, service: "SEO", total: 9999, paid: 0 },
    { clientKey: "hkd_cleaning", monthKey: "2026-11", dueDay: 9, service: "SEO", total: 6000, paid: 0 },
    { clientKey: "baswa_sai", monthKey: "2026-11", dueDay: 30, service: "SEO", total: 6000, paid: 6000 },
    { clientKey: "bvsn_murthy", monthKey: "2026-11", dueDay: 30, service: "SEO", total: 6000, paid: 6000 },
    { clientKey: "raymond", monthKey: "2026-11", dueDay: 15, service: "SEO", total: 15000, paid: 0 },
    { clientKey: "sg_packers", monthKey: "2026-11", dueDay: 27, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "insidesz", monthKey: "2026-11", dueDay: 10, service: "SEO", total: 9999, paid: 9999 },
    { clientKey: "havyukth_bike", monthKey: "2026-11", dueDay: 10, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "giftow", monthKey: "2026-11", dueDay: 18, service: "SEO", total: 9999, paid: 9999 },
    { clientKey: "fortune_real_estate", monthKey: "2026-11", dueDay: 18, service: "SEO", total: 9999, paid: 9999 },
    { clientKey: "vihaa_banquets", monthKey: "2026-11", dueDay: 28, service: "SEO", total: 9999, paid: 9999 },
    { clientKey: "karthikaya_family", monthKey: "2026-11", dueDay: 28, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "ss_cooling", monthKey: "2026-11", dueDay: 28, service: "SEO", total: 9999, paid: 9999 },
    { clientKey: "jagan_septic", monthKey: "2026-11", dueDay: 28, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "aayansh_septic", monthKey: "2026-11", dueDay: 28, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "as_home_guntur", monthKey: "2026-11", dueDay: 25, service: "SEO", total: 12000, paid: 12000 },
    { clientKey: "tempo_bazaar", monthKey: "2026-11", dueDay: 28, service: "SEO", total: 9000, paid: 9000 },

    // --- DECEMBER 2026 (DEC sheet) ---
    { clientKey: "prasad_cell_care", monthKey: "2026-12", dueDay: 1, service: "SEO", total: 2500, paid: 2500 },
    { clientKey: "pcc_academy", monthKey: "2026-12", dueDay: 1, service: "SEO", total: 2500, paid: 2500 },
    { clientKey: "dhruva", monthKey: "2026-12", dueDay: 11, service: "SEO", total: 4000, paid: 4000 },
    { clientKey: "rs_chimney", monthKey: "2026-12", dueDay: 11, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "7hills", monthKey: "2026-12", dueDay: 13, service: "SEO", total: 3500, paid: 3500 },
    { clientKey: "cash_counting", monthKey: "2026-12", dueDay: 16, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "walki_talki", monthKey: "2026-12", dueDay: 20, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "as_home_hyd", monthKey: "2026-12", dueDay: 11, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "aim_software", monthKey: "2026-12", dueDay: 23, service: "SEO", total: 5000, paid: 5000, notes: "Part of ₹10,000 combined settlement (Nov + Dec)" },
    { clientKey: "sneha_groups", monthKey: "2026-12", dueDay: 24, service: "SEO", total: 6000, paid: 6000 },
    { clientKey: "cake_xpress", monthKey: "2026-12", dueDay: 27, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "tanvi_mobiles", monthKey: "2026-12", dueDay: 5, service: "SEO", total: 20000, paid: 0 },
    { clientKey: "vmobi_tech", monthKey: "2026-12", dueDay: 5, service: "SEO", total: 20000, paid: 20000 },
    { clientKey: "neo_skin", monthKey: "2026-12", dueDay: 5, service: "SEO", total: 7000, paid: 7000 },
    { clientKey: "neo_skin", monthKey: "2026-12", dueDate: "2026-12-01", service: "Google Ads", total: 15000, paid: 0 },
    { clientKey: "sri_amma_packers", monthKey: "2026-12", dueDay: 19, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "n_caterers", monthKey: "2026-12", dueDay: 27, service: "SEO", total: 4500, paid: 4500 },
    { clientKey: "krishna_sai_dental", monthKey: "2026-12", dueDay: 5, service: "SEO", total: 6999, paid: 6999 },
    { clientKey: "corlira", monthKey: "2026-12", dueDay: 26, service: "SEO", total: 10000, paid: 0 },
    { clientKey: "vihar_tanuku", monthKey: "2026-12", dueDay: 29, service: "SEO", total: 9999, paid: 0 },
    { clientKey: "yes_drive", monthKey: "2026-12", dueDay: 17, service: "SEO", total: 5000, paid: 0 },
    { clientKey: "kr_packers", monthKey: "2026-12", dueDay: 30, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "journey_wheels", monthKey: "2026-12", dueDay: 17, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "baswa_sai", monthKey: "2026-12", dueDay: 30, service: "SEO", total: 6000, paid: 0 },
    { clientKey: "bvsn_murthy", monthKey: "2026-12", dueDay: 30, service: "SEO", total: 6000, paid: 0 },
    { clientKey: "sudantha", monthKey: "2026-12", dueDay: 9, service: "SEO", total: 5000, paid: 0 },
    { clientKey: "wow_branding", monthKey: "2026-12", dueDay: 5, service: "SEO", total: 6999, paid: 6999 },
    { clientKey: "true_eye_hyd", monthKey: "2026-12", dueDay: 8, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "true_eye_vja", monthKey: "2026-12", dueDay: 8, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "private_police", monthKey: "2026-12", dueDay: 8, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "sg_packers", monthKey: "2026-12", dueDay: 27, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "aruna_studio", monthKey: "2026-12", dueDay: 2, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "insidesz", monthKey: "2026-12", dueDay: 10, service: "SEO", total: 6000, paid: 6000 },
    { clientKey: "insidesz", monthKey: "2026-12", dueDate: "2026-12-30", service: "Meta Ads", total: 6000, paid: 6000 },
    { clientKey: "havyukth_bike", monthKey: "2026-12", dueDay: 10, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "as_home_guntur", monthKey: "2026-12", dueDay: 16, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "hkd_cleaning", monthKey: "2026-12", dueDay: 9, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "whisper_vintage", monthKey: "2026-12", dueDay: 5, service: "SEO", total: 7000, paid: 7000 },
    { clientKey: "giftow", monthKey: "2026-12", dueDay: 18, service: "SEO", total: 6000, paid: 6000 },
    { clientKey: "fortune_real_estate", monthKey: "2026-12", dueDay: 18, service: "SEO", total: 9999, paid: 9999, notes: "₹10,000 received in sheet (incl. ₹1 rounding)" },
    { clientKey: "vihaa_banquets", monthKey: "2026-12", dueDay: 28, service: "SEO", total: 9999, paid: 0 },
    { clientKey: "karthikaya_family", monthKey: "2026-12", dueDay: 28, service: "SEO", total: 5000, paid: 0 },
    { clientKey: "ss_cooling", monthKey: "2026-12", dueDay: 28, service: "SEO", total: 9999, paid: 0 },
    { clientKey: "jagan_septic", monthKey: "2026-12", dueDay: 28, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "aayansh_septic", monthKey: "2026-12", dueDay: 28, service: "SEO", total: 6999, paid: 0 },
    { clientKey: "tempo_bazaar", monthKey: "2026-12", dueDay: 28, service: "SEO", total: 7000, paid: 7000 },
    { clientKey: "gsa_projects", monthKey: "2026-12", dueDay: 1, service: "SEO", total: 15000, paid: 15000 },
    { clientKey: "ravindra_fancy", monthKey: "2026-12", dueDay: 1, service: "SEO", total: 4000, paid: 4000 },
    { clientKey: "shree_sai_customs", monthKey: "2026-12", dueDay: 3, service: "SEO", total: 25000, paid: 15000, notes: "Partial payment received; ₹10,000 balance pending" },
    { clientKey: "apna_car", monthKey: "2026-12", dueDay: 15, service: "SEO", total: 6000, paid: 0 },
    { clientKey: "dolphin_ro", monthKey: "2026-12", dueDay: 11, service: "SEO", total: 20000, paid: 20000 },
    { clientKey: "vijay_cars", monthKey: "2026-12", dueDay: 12, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "visakha_polymers", monthKey: "2026-12", dueDay: 15, service: "SEO", total: 2500, paid: 2500 },
    { clientKey: "lakshya_preschool", monthKey: "2026-12", dueDay: 15, service: "SEO", total: 2500, paid: 2500 },
    { clientKey: "maneo_salon", monthKey: "2026-12", dueDay: 15, service: "SEO", total: 8000, paid: 7500, notes: "₹7,500 received; ₹500 balance pending" },
    { clientKey: "foot_relax", monthKey: "2026-12", dueDay: 15, service: "SEO", total: 8000, paid: 0 },
    { clientKey: "sri_gayatri_pooja", monthKey: "2026-12", dueDay: 15, service: "SEO", total: 9999, paid: 9999 },
    { clientKey: "sri_gayatri_pooja", monthKey: "2026-12", dueDay: 15, service: "Website", total: 6000, paid: 6000 },
    { clientKey: "maharshi_english", monthKey: "2026-12", dueDay: 15, service: "SEO", total: 5000, paid: 5000 },
    { clientKey: "maharshi_english", monthKey: "2026-12", dueDay: 15, service: "Website & Meta Ads", total: 10000, paid: 0 },
    { clientKey: "ultra_pest", monthKey: "2026-12", dueDay: 15, service: "SEO", total: 6999, paid: 0 },
    // --- Additional Paid Ad Entries from google ads meta ads sheet ---
    { clientKey: "insidesz", monthKey: "2026-11", dueDate: "2026-11-26", service: "Meta Ads", total: 6000, paid: 6000, notes: "From google ads meta ads sheet (Row 8, 26-Nov-2026)" },
    { clientKey: "sonti_sand", monthKey: "2026-12", dueDate: "2026-12-18", service: "Meta Ads", total: 5500, paid: 5500, notes: "From google ads meta ads sheet (Row 16, 18-Dec-2026)" },
  ];

  let receiptSeq = 1;
  for (let i = 0; i < realInvoices.length; i++) {
    const spec = realInvoices[i];
    const clientId = clientIdByKey.get(spec.clientKey);
    if (!clientId) throw new Error(`Missing client key: ${spec.clientKey}`);
    const issueDate = `${spec.monthKey}-01`;
    const dueDate = spec.dueDate || makeDateKey(spec.monthKey, spec.dueDay ?? 15);
    const balanceDue = Math.max(0, spec.total - spec.paid);
    const status =
      balanceDue === 0
        ? "PAID"
        : spec.paid > 0
        ? "PARTIAL"
        : dueDate < today
        ? "OVERDUE"
        : "SENT";

    const inv = await prisma.invoice.create({
      data: {
        invoiceNumber: `IDM/2026-27/${String(i + 1).padStart(3, "0")}`,
        clientId,
        issueDate,
        dueDate,
        subtotal: spec.total,
        discount: 0,
        gstRate: 0,
        gstAmount: 0,
        totalAmount: spec.total,
        paidAmount: spec.paid,
        balanceDue,
        status,
        notes: spec.notes || `IDM Smart Tech ${spec.service} retainer (${spec.monthKey})`,
        createdById: raghuId,
        items: {
          create: {
            description: `${spec.service} (${spec.monthKey})`,
            quantity: 1,
            unitPrice: spec.total,
            amount: spec.total,
          },
        },
      },
    });

    if (spec.paid > 0) {
      const paymentDate =
        spec.clientKey === "aim_software" && spec.monthKey === "2026-11"
          ? "2026-12-23"
          : dueDate <= today
          ? dueDate
          : today;
      await prisma.payment.create({
        data: {
          receiptNumber: `IDM/RCP/2026-27/${String(receiptSeq).padStart(3, "0")}`,
          invoiceId: inv.id,
          amount: spec.paid,
          paymentDate,
          method: "UPI",
          notes: spec.paid === spec.total ? "Received (Marked DONE in accounts sheet)" : "Partial payment from accounts sheet",
          recordedById: raghuId,
        },
      });
      receiptSeq += 1;
    }
  }

  // 9. Reusable Quotation Templates (grounded in real IDM Smart Tech service pricing)
  const quotationTemplates = [
    {
      name: "Standard Business SEO Package",
      category: "SEO",
      defaultTitle: "Monthly Local & Business SEO Growth Proposal",
      items: [
        { serviceName: "Search Engine Optimization (SEO)", deliverables: "Keyword research, on-page optimization, technical SEO fixes, Google Search Console monitoring, monthly progress report", quantity: 1, unitPrice: 5000 },
      ],
      scopeNotes: "Monthly SEO retainer focused on improving organic search rankings, local discovery, and qualified inbound calls.",
      termsAndConditions: "1. Monthly retainer billed in advance on the agreed due date.\n2. SEO results typically compound over 3–6 months.\n3. Client provides timely website/GBP manager access.",
    },
    {
      name: "Local SEO & GMB Growth Retainer",
      category: "Local SEO",
      defaultTitle: "Google Business Profile & Map Pack Optimization Proposal",
      items: [
        { serviceName: "Local SEO & GMB Optimization", deliverables: "GMB profile optimization, weekly posts, local citation building, review response strategy, competitor spam monitoring, monthly ranking report", quantity: 1, unitPrice: 6999 },
      ],
      scopeNotes: "Designed for clinics, service businesses, and local brands looking to rank in Google Maps Top 3.",
      termsAndConditions: "1. Billing cycle: Monthly recurring.\n2. Google ranking positions depend on proximity, competition, and review velocity.\n3. Direct WhatsApp & call reporting included.",
    },
    {
      name: "Meta Ads & Social Media Management",
      category: "Meta Ads",
      defaultTitle: "Instagram & Facebook Lead Generation Proposal",
      items: [
        { serviceName: "Meta Ads & Social Media Management", deliverables: "Campaign setup, audience targeting, ad creative guidance, lead form optimization, weekly CPL tuning, performance reporting", quantity: 1, unitPrice: 10000 },
      ],
      scopeNotes: "Agency management fee covers strategy, execution, and optimization. Ad spend is paid directly to Meta by the client.",
      termsAndConditions: "1. Management fee excludes Meta/Google ad spend.\n2. Ad account billing remains directly under the client's payment method.\n3. Valid for 15 days from issue date.",
    },
    {
      name: "Performance Google Ads & Lead Generation",
      category: "Google Ads",
      defaultTitle: "High-Intent Google Search & Call Ads Proposal",
      items: [
        { serviceName: "Google Ads (PPC) Management", deliverables: "Keyword research, negative keyword sculpting, search & call campaigns, conversion tracking setup, bid optimization, weekly summary", quantity: 1, unitPrice: 15000 },
      ],
      scopeNotes: "Captures active search buyers looking for your services right now across target Hyderabad / regional PIN codes.",
      termsAndConditions: "1. Agency management fee excludes Google Ads budget.\n2. Weekly optimization calls & live dashboard reporting included.\n3. Payment due prior to campaign launch.",
    },
    {
      name: "Website Design + Local SEO Launch Bundle",
      category: "Website",
      defaultTitle: "Business Website Development & Local SEO Launch Proposal",
      items: [
        { serviceName: "Responsive Business Website", deliverables: "Mobile-first UI design, up to 5–7 pages, WhatsApp/call CTAs, contact form, basic speed & on-page SEO setup", quantity: 1, unitPrice: 10000 },
        { serviceName: "Local SEO & GMB Launch Setup", deliverables: "Google Business Profile audit/optimization, local keyword mapping, Search Console & Analytics setup", quantity: 1, unitPrice: 6000 },
      ],
      scopeNotes: "End-to-end digital presence launch combining a high-converting website with Google Maps visibility.",
      termsAndConditions: "1. 50% advance to initiate project; 50% upon launch sign-off.\n2. Domain and hosting charges billed separately at actuals if not already owned.\n3. Valid for 15 days.",
    },
  ];

  for (const qt of quotationTemplates) {
    await prisma.quotationTemplate.create({
      data: {
        name: qt.name,
        category: qt.category,
        defaultTitle: qt.defaultTitle,
        itemsJson: JSON.stringify(qt.items),
        scopeNotes: qt.scopeNotes,
        termsAndConditions: qt.termsAndConditions,
        isActive: true,
      },
    });
  }

  // 10. WhatsApp Templates & Automation Rules (clean — 0 fake logs!)
  const templatesData = [
    {
      name: "Friendly Payment Reminder (Before Due)",
      category: "PAYMENT_REMINDER",
      body: "Hello {{contact_person}}, this is a gentle reminder from {{company_name}} that invoice *{{invoice_number}}* for *{{amount_due}}* is due on *{{due_date}}*.\n\nUPI ID: {{upi_id}}\nPlease reply here if you need any assistance. Thank you!",
      variables: ["contact_person", "company_name", "invoice_number", "amount_due", "due_date", "upi_id"],
    },
    {
      name: "Payment Due Today Alert",
      category: "PAYMENT_REMINDER",
      body: "Hi {{contact_person}}, your invoice *{{invoice_number}}* for *{{amount_due}}* with {{company_name}} is due *today ({{due_date}})*.\n\nQuick Pay UPI: {{upi_id}}\nBank: {{bank_details}}\nKindly share the UTR screenshot once transferred.",
      variables: ["contact_person", "invoice_number", "amount_due", "company_name", "due_date", "upi_id", "bank_details"],
    },
    {
      name: "Overdue Payment Follow-up",
      category: "OVERDUE_ALERT",
      body: "Dear {{contact_person}}, invoice *{{invoice_number}}* for *{{client_name}}* (*{{amount_due}}*) is currently overdue by *{{days_overdue}} days* (due {{due_date}}).\n\nKindly arrange settlement at your earliest via UPI: {{upi_id}} or contact us at {{company_phone}}.",
      variables: ["contact_person", "invoice_number", "client_name", "amount_due", "days_overdue", "due_date", "upi_id", "company_phone"],
    },
    {
      name: "Retainer Renewal Notice",
      category: "RENEWAL",
      body: "Hello {{contact_person}}, your monthly digital growth retainer with {{company_name}} for *{{client_name}}* ({{amount_due}}) is coming up for renewal on *{{renewal_date}}*. Let us know if you'd like to schedule a quick strategy review!",
      variables: ["contact_person", "company_name", "client_name", "amount_due", "renewal_date"],
    },
    {
      name: "Payment Receipt Acknowledgement",
      category: "RECEIPT",
      body: "Thank you, {{contact_person}}! We have received your payment for invoice *{{invoice_number}}* ({{total_amount}}). Your account with {{company_name}} is up to date. Wishing {{client_name}} continued growth!",
      variables: ["contact_person", "invoice_number", "total_amount", "company_name", "client_name"],
    },
  ];

  const tplMap = new Map<string, string>();
  for (const t of templatesData) {
    const rec = await prisma.whatsAppTemplate.create({
      data: {
        name: t.name,
        category: t.category,
        body: t.body,
        variablesJson: JSON.stringify(t.variables),
        isActive: true,
      },
    });
    tplMap.set(t.name, rec.id);
  }

  await prisma.whatsAppRule.createMany({
    data: [
      { name: "3 Days Before Due Date", triggerType: "BEFORE_DUE", daysOffset: -3, templateId: tplMap.get("Friendly Payment Reminder (Before Due)")!, isActive: true },
      { name: "On Due Date Reminder", triggerType: "ON_DUE", daysOffset: 0, templateId: tplMap.get("Payment Due Today Alert")!, isActive: true },
      { name: "3 Days Overdue Escalation", triggerType: "AFTER_DUE", daysOffset: 3, templateId: tplMap.get("Overdue Payment Follow-up")!, isActive: true },
      { name: "7 Days Overdue Escalation", triggerType: "AFTER_DUE", daysOffset: 7, templateId: tplMap.get("Overdue Payment Follow-up")!, isActive: true },
    ],
  });

  await prisma.auditLog.create({
    data: {
      actorId: userIds.get("IDM-000")!,
      actorName: "System Administrator",
      actorRole: "ADMIN",
      action: "CLEAN_REAL_DATA_IMPORTED",
      entityType: "SYSTEM",
      detailsJson: JSON.stringify({
        employees: usersData.length,
        clients: realClients.length,
        invoices: realInvoices.length,
        quotationTemplates: quotationTemplates.length,
      }),
      ipAddress: "127.0.0.1",
    },
  });

  console.log(
    `Clean real-data seed complete! ${usersData.length} team accounts, ${realClients.length} unique clients, ${realInvoices.length} real Nov/Dec invoices, ${quotationTemplates.length} quotation templates.`
  );
  console.log("Default login password for all Employee IDs: Idm@2026");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
