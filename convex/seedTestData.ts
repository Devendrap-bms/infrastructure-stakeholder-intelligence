import { mutation } from "./_generated/server";
import { v } from "convex/values";

/**
 * Development-only test data seed script.
 * Safe to run multiple times - uses upsert pattern to prevent duplicates.
 *
 * Usage: bunx convex run seedTestData
 *
 * IMPORTANT: This script is for development environment only.
 * Never run against production databases.
 */

export const seedTestData = mutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();

    // Check if seed already ran (idempotent)
    const existingDepts = await ctx.db.query("departments").collect();
    if (existingDepts.length > 0) {
      console.log("Seed data already exists. Skipping...");
      return { skipped: true, message: "Data already seeded", departmentsCount: existingDepts.length };
    }

    // Create test departments
    const deptWater = await ctx.db.insert("departments", {
      name: "Water Supply Department",
      description: "Responsible for water supply infrastructure planning",
      code: "PWD",
      createdAt: now,
      updatedAt: now,
      createdBy: "dev-admin",
      isActive: true,
    });

    const deptRoads = await ctx.db.insert("departments", {
      name: "Roads & Highways Department",
      description: "Responsible for road infrastructure and maintenance",
      code: "ROADS",
      createdAt: now,
      updatedAt: now,
      createdBy: "dev-admin",
      isActive: true,
    });

    // Create test mitigations (templates)
    const mitigateEnvironmental = await ctx.db.insert("mitigations", {
      category: "environmental",
      description: "Conduct regular environmental monitoring and impact assessments",
      standard: true,
    });

    const mitigateSocial = await ctx.db.insert("mitigations", {
      category: "social",
      description: "Engage with local communities through public hearings and consultations",
      standard: true,
    });

    // Create test project
    const projectId = await ctx.db.insert("projects", {
      name: "Bangalore Water Pipeline Expansion",
      description: "Planning and design for water supply pipeline expansion to serve 50,000 residents in East Bangalore",
      location: {
        lat: 12.9716,
        lng: 77.5946,
        address: "East Bangalore, Karnataka, India",
      },
      startDate: now,
      expectedEndDate: now + 86400000 * 365, // 1 year
      status: "active",
      publicationStatus: "draft",
      createdAt: now,
      updatedAt: now,
      ownerId: "dev-admin",
      departmentId: deptWater,
    });

    // Add project to department_members (so admin can access)
    await ctx.db.insert("department_members", {
      departmentId: deptWater,
      userId: "dev-admin",
      role: "admin",
      joinedAt: now,
    });

    // Add project owner membership
    await ctx.db.insert("project_members", {
      projectId,
      userId: "dev-admin",
      role: "owner",
      joinedAt: now,
    });

    console.log("Seed data created successfully!");
    return {
      success: true,
      departmentsCreated: 2,
      projectsCreated: 1,
      mitigationsCreated: 2,
      departmentIds: [deptWater.toString(), deptRoads.toString()],
      projectId: projectId.toString(),
    };
  },
});

/**
 * Clear all test data from the database.
 * Usage: bunx convex run clearTestData
 *
 * WARNING: This deletes all data! Use only in development.
 */
export const clearTestData = mutation({
  args: {},
  handler: async (ctx) => {
    const tables = [
      "departments",
      "projects",
      "project_members",
      "department_members",
      "mitigations",
      "users",
      "documents",
      "citizen_feedback",
      "risks",
      "risk_mitigations",
      "evidence_items",
      "residual_risk_assessments",
      "historical_evidence",
      "concerns",
      "graph_entities",
      "graph_relationships",
    ];

    let totalDeleted = 0;

    for (const table of tables) {
      const records = await ctx.db.query(table as any).collect();
      for (const record of records) {
        await ctx.db.delete(record._id);
      }
      totalDeleted += records.length;
    }

    return {
      success: true,
      totalDeleted,
      tablesCleared: tables,
    };
  },
});