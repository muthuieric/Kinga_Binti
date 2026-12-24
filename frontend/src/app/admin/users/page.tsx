import { PageHead } from "@/components/PageHead";
import { pageMetadata } from "@/lib/metadata";
import { Users } from "./users";

export const metadata = pageMetadata("Users — Kinga Binti", "Accounts of your organisation.");

export default function UsersPage() {
  return (
    <>
      <PageHead
        eyebrow="Admin"
        title="Users"
        desc="Accounts of your organisation. New users replace the temporary password at their first login."
      />
      <Users />
    </>
  );
}
