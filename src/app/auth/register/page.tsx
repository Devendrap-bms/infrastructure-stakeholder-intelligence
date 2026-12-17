import { redirect } from "next/navigation";

// Kept so old links keep working. Registration lives at /auth/signup.
export default function RegisterRedirect() {
  redirect("/auth/signup");
}