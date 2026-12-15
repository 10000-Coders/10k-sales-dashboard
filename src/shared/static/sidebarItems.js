import {
  LayoutDashboard,
  Users,
  UserPlus,
  Activity,
  GraduationCap,
  CreditCard,
  BarChart3,
  Layers,
  Share2,
  ClipboardList,
  // Trophy, // scholarship test
  Presentation,
  UserCog,
  MessageCircle,
} from "lucide-react";

/** Nav + page title for /public-challenges (scholarship tests). */
export const SCHOLARSHIP_TEST_NAV_LABEL = "Scholarship test";

export const routeObject = {
  "/": "Dashboard",
  "/leads": "Leads",
  "/wati-automations": "WATI automations",
  "/sales-persons": "Sales persons",
  "/referrals": "Referrals",
  "/activities": "Activities",
  "/students": "Students",
  "/payments": "Payments",
  "/demo-reviews": "Demo Reviews",
  "/demo-students": "Demo Students",
  "/demo-students/transfer": "Transfer Demo Students",
  "/demo-trainers": "Demo Trainers",
  "/batches": "Batches",
  "/reports/date-account-summary": "Account Summary",
  "/reports/date-account-detail": "Account Deposit Report",
  // "/public-challenges": SCHOLARSHIP_TEST_NAV_LABEL,
};

export const MenuItems = [
  { text: "Dashboard", icon: LayoutDashboard },
  { text: "Leads", icon: UserPlus },
  { text: "WATI automations", icon: MessageCircle, managerOrSuperAdminOnly: true },
  { text: "Students", icon: GraduationCap },
  { text: "Payments", icon: CreditCard, adminOrManagerOnly: true, allowCounselor: true },
  { text: "Batches", icon: Layers, managerOnly: true },
  { text: "Account Summary", icon: BarChart3, managerOnly: true },
  { text: "Referrals", textForCounselor: "Your referral leads", icon: Share2 },
  { text: "Demo Reviews", icon: ClipboardList },
  { text: "Demo Students", icon: Presentation },
  { text: "Demo Trainers", icon: UserCog, managerOrSuperAdminOnly: true },
  // { text: SCHOLARSHIP_TEST_NAV_LABEL, icon: Trophy, adminManagerSuperAdminOnly: true },
  { text: "Sales persons", icon: Users, managerOrSuperAdminOnly: true },
  { text: "Activities", icon: Activity },
];
