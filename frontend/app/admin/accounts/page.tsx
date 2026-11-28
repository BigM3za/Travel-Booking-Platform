import { AccountActions } from '@/components/accounts/admin/account-actions';
import { AdminList, humanize } from '@/components/accounts/admin/list';
import { DateOnly } from '@/components/ui/format';
import { ROLES, type Account } from '@/lib/api/types';

type Row = Pick<Account, 'id' | 'name' | 'email' | 'role' | 'status' | 'createdAt'>;

export default async function AccountsPage({ searchParams }: PageProps<'/admin/accounts'>) {
  return (
    <AdminList<Row>
      title="Accounts"
      pathname="/admin/accounts"
      endpoint="/admin/accounts"
      params={await searchParams}
      filters={[
        { name: 'search', label: 'Name or email' },
        { name: 'role', label: 'Role', options: ROLES },
        { name: 'status', label: 'Status', options: ['ACTIVE', 'SUSPENDED', 'DEACTIVATED'] },
      ]}
      render={(account) => (
        <>
          <h2 className="font-semibold">{account.name}</h2>
          <p>{account.email}</p>
          <p className="my-2 text-sm text-muted">
            {humanize(account.role)} · {humanize(account.status)} · Registered{' '}
            <DateOnly value={account.createdAt} />
          </p>
          {account.role !== 'ADMIN' && <AccountActions account={account} />}
        </>
      )}
    />
  );
}
