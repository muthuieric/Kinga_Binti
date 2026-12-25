import { PageHead } from "@/components/PageHead";
import { T } from "@/lib/i18n";
import { pageMetadata } from "@/lib/metadata";
import { Users } from "./users";

export const metadata = pageMetadata("Users — Kinga Binti", "Accounts of your organisation.");

export default function UsersPage() {
  return (
    <>
      <PageHead title={<T k="users" />} desc={<T k="usersDesc" />} />
      <Users />
    </>
  );
}
