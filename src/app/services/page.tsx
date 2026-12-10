"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ShieldCheck,
  Users,
  FileText,
  BarChart3,
  Brain,
  AlertTriangle,
  Search,
} from "lucide-react";

const services = [
  {
    title: "Risk Intelligence Engine",
    icon: ShieldCheck,
    description: "Identify, assess, and monitor infrastructure risks with evidence traceability.",
    features: ["Risk identification", "Evidence linkage", "Mitigation tracking", "Impact analysis"],
    href: "/dashboard",
  },
  {
    title: "Stakeholder Insights",
    icon: Users,
    description: "Multilingual citizen feedback analysis for inclusive stakeholder engagement.",
    features: ["Feedback aggregation", "Category classification", "Entity extraction", "Sentiment analysis"],
    href: "/public/projects",
  },
  {
    title: "Document Analysis",
    icon: FileText,
    description: "Automated analysis of technical infrastructure documents.",
    features: ["Multi-format support", "Entity extraction", "Status tracking", "Knowledge graph population"],
    href: "/dashboard",
  },
  {
    title: "Knowledge Graph",
    icon: Brain,
    description: "Semantic exploration of projects, documents, and evidence.",
    features: ["Entity relationships", "Evidence traceability", "Impact mapping", "Historical analogues"],
    href: "/dashboard",
  },
  {
    title: "Analytics Dashboard",
    icon: BarChart3,
    description: "Comprehensive metrics and insights for informed decision-making.",
    features: ["Risk metrics", "Feedback analysis", "Project overview", "Trend analysis"],
    href: "/dashboard",
  },
  {
    title: "Priority Review",
    icon: AlertTriangle,
    description: "Official review and prioritization of infrastructure projects.",
    features: ["Scoring methodology", "Review workflows", "Override management", "Audit trails"],
    href: "/dashboard",
  },
];

export default function ServicesPage() {
  return (
    <div className="flex flex-col min-h-screen">
      <header className="px-4 lg:px-6 h-14 flex items-center border-b">
        <Link href="/" className="flex items-center gap-2 px-2 py-2">
          <Search className="h-6 w-6 mr-2" />
          <span className="font-bold text-lg">Infrastructure Intelligence</span>
        </Link>
        <nav className="ml-auto flex gap-4 sm:gap-6">
          <Link href="/" className="text-sm font-medium hover:underline underline-offset-4">Home</Link>
          <Link href="/services" className="text-sm font-medium hover:underline underline-offset-4">Services</Link>
          <Link href="/public/projects" className="text-sm font-medium hover:underline underline-offset-4">Projects</Link>
          <Link href="/auth/login" className="text-sm font-medium hover:underline underline-offset-4">Login</Link>
          <Link href="/auth/signup">
            <Button size="sm">Sign Up</Button>
          </Link>
        </nav>
      </header>
      <main className="flex-1">
        <section className="w-full py-12 md:py-24">
          <div className="container px-4 md:px-6">
            <div className="flex flex-col items-center space-y-4 text-center mb-12">
              <h1 className="text-3xl font-bold">Our Services</h1>
              <p className="mx-auto max-w-[700px] text-muted-foreground">
                Comprehensive stakeholder intelligence and risk management solutions for infrastructure planning.
              </p>
            </div>
            <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
              {services.map((service) => (
                <div key={service.title} className="bg-background p-6 rounded-lg border shadow-sm">
                  <div className="bg-primary/10 p-3 rounded-full w-16 h-16 flex items-center justify-center mb-4">
                    <service.icon className="h-8 w-8 text-primary" />
                  </div>
                  <h3 className="text-xl font-bold mb-2">{service.title}</h3>
                  <p className="text-muted-foreground mb-4">{service.description}</p>
                  <ul className="text-sm text-muted-foreground space-y-1 mb-4">
                    {service.features.map((f) => (
                      <li key={f}>• {f}</li>
                    ))}
                  </ul>
                  <Link href={service.href}>
                    <Button variant="outline" size="sm" className="w-full">
                      Learn More
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="py-6 w-full shrink-0 border-t text-center text-sm text-muted-foreground">
        &copy; 2026 Infrastructure Stakeholder Intelligence Platform. All rights reserved.
      </footer>
    </div>
  );
}