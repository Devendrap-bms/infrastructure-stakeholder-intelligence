import { redirect } from "next/navigation";

// /citizen on its own opens the citizen dashboard
export default function CitizenIndex() {
  redirect("/citizen/dashboard");
}