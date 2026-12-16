import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import UsersTab from './accounts/UsersTab.jsx';
import OrgTab from './accounts/OrgTab.jsx';
import RolesTab from './accounts/RolesTab.jsx';
import SystemTab from './accounts/SystemTab.jsx';

export default function Accounts() {
  const { can } = useAuth();
  const tabs = [
    { key: 'users', label: '👥 ผู้ใช้งาน', el: <UsersTab /> },
    { key: 'org', label: '🏭 แผนกและพื้นที่', el: <OrgTab /> },
    { key: 'roles', label: '🔑 สิทธิ์การใช้งาน', el: <RolesTab /> },
    can('system.view') && { key: 'system', label: '⚙️ ระบบ (Developer)', el: <SystemTab /> },
  ].filter(Boolean);
  const [tab, setTab] = useState('users');

  return (
    <>
      <div className="page-head">
        <div>
          <h1>จัดการบัญชี</h1>
          <p>{can('user.manage') ? 'จัดการผู้ใช้งาน สิทธิ์ แผนก และพื้นที่รับผิดชอบ' : 'ดูข้อมูลผู้ใช้งานในแผนกของคุณ (อ่านอย่างเดียว)'}</p>
        </div>
      </div>
      <div className="tabs">
        {tabs.map((t) => <button key={t.key} className={`tab ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>
      {tabs.find((t) => t.key === tab)?.el}
    </>
  );
}
