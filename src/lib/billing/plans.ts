export type PlanId = "starter" | "professional" | "business";

export interface Plan {
  id: PlanId;
  name: string;
  priceMonthly: number;
  leadLimit: number;
  users: number;
  blurb: string;
  features: string[];
  autonomousFollowups: boolean;
  priceEnv: string; // env var holding the Stripe Price ID
}

// Initial pricing hypotheses — not final. Edit here; everything else reads from this file.
export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    priceMonthly: 49,
    leadLimit: 100,
    users: 1,
    blurb: "For owner-operators who can't answer every inquiry.",
    features: ["Up to 100 leads / month", "AI-drafted first responses", "Approval inbox", "Basic follow-ups (approval required)", "Lead pipeline & search"],
    autonomousFollowups: false,
    priceEnv: "STRIPE_PRICE_STARTER",
  },
  {
    id: "professional",
    name: "Professional",
    priceMonthly: 99,
    leadLimit: 500,
    users: 3,
    blurb: "For growing shops that want follow-ups on autopilot.",
    features: ["Up to 500 leads / month", "Autonomous follow-up sequences", "Appointment booking & calendar", "Analytics dashboard", "Custom AI personality & templates"],
    autonomousFollowups: true,
    priceEnv: "STRIPE_PRICE_PROFESSIONAL",
  },
  {
    id: "business",
    name: "Business",
    priceMonthly: 199,
    leadLimit: 2000,
    users: 10,
    blurb: "For multi-crew companies with high inquiry volume.",
    features: ["Up to 2,000 leads / month", "Everything in Professional", "Up to 10 team members", "Advanced reporting & audit log", "Priority support"],
    autonomousFollowups: true,
    priceEnv: "STRIPE_PRICE_BUSINESS",
  },
];

export const planById = (id: string) => PLANS.find((p) => p.id === id);
