import React, { useCallback, useEffect, useState } from 'react';
import { UserPlus, Shield, Activity } from 'lucide-react';
import api, { getApiErrorMessage } from '@/services/api';
import { useToast } from '@/context/ToastContext';
import { formatDateTime } from '@/utils/format';
import { Button } from '@/components/ui/Button';
import { Input, Label, Select } from '@/components/ui/FormControls';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';

export function EmployeesPage() {
  const toast = useToast();
  const [employees, setEmployees] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [activityLogs, setActivityLogs] = useState(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    role: 'STAFF',
    designation: 'Fashion Advisor & Cashier',
    maxDiscountPercent: 10,
    canRespondWhatsapp: true,
    canProcessReturns: true
  });

  const loadEmployees = useCallback(async () => {
    const res = await api.get('/employees');
    setEmployees(res.data.data || []);
  }, []);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/employees', {
        ...form,
        maxDiscountPercent: Number(form.maxDiscountPercent)
      });
      toast.success('Employee account created');
      setModalOpen(false);
      setForm({
        fullName: '',
        email: '',
        phone: '',
        password: '',
        role: 'STAFF',
        designation: 'Fashion Advisor & Cashier',
        maxDiscountPercent: 10,
        canRespondWhatsapp: true,
        canProcessReturns: true
      });
      await loadEmployees();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const toggleActive = async (emp) => {
    try {
      await api.put(`/employees/${emp.id}`, { isActive: !emp.isActive });
      toast.info(`${emp.fullName} ${!emp.isActive ? 'activated' : 'deactivated'}`);
      await loadEmployees();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const viewActivity = async (emp) => {
    const res = await api.get(`/employees/${emp.id}/activity`);
    setActivityLogs({ employee: emp, logs: res.data.data || [] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">Employees &amp; Access Control</h1>
          <p className="text-sm text-[#71717A]">Manage staff cashiers, roles, discount ceilings &amp; activity logs</p>
        </div>
        <Button variant="gold" onClick={() => setModalOpen(true)}>
          <UserPlus className="h-4 w-4" /> Add Staff / Admin
        </Button>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E5E0D5] bg-[#FAF8F5] text-xs uppercase text-[#71717A]">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Role / Designation</th>
                <th className="px-4 py-3">Permissions</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE6]">
              {employees.map((emp) => (
                <tr key={emp.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{emp.fullName}</p>
                    <p className="text-xs text-[#71717A]">{emp.user?.email} • {emp.employeeCode}</p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={emp.user?.role === 'ADMIN' ? 'gold' : 'secondary'}>
                      <Shield className="mr-1 h-3 w-3" /> {emp.user?.role}
                    </Badge>
                    <p className="mt-1 text-xs text-[#71717A]">{emp.designation}</p>
                  </td>
                  <td className="px-4 py-3 text-xs space-y-0.5">
                    <p>Max POS Disc: <strong>{Number(emp.maxDiscountPercent)}%</strong></p>
                    <p>WhatsApp: {emp.canRespondWhatsapp ? 'Yes' : 'No'} • Returns: {emp.canProcessReturns ? 'Yes' : 'No'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={emp.isActive ? 'success' : 'danger'}>
                      {emp.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <Button size="sm" variant="outline" onClick={() => viewActivity(emp)}>
                      <Activity className="h-3.5 w-3.5" /> Activity
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => toggleActive(emp)}>
                      {emp.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Store Employee">
        <form onSubmit={handleCreate} className="space-y-3">
          <div><Label>Full Name</Label><Input required value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} className="mt-1" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Email</Label><Input type="email" required value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="mt-1" /></div>
            <div><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="mt-1" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Initial Password</Label><Input type="password" required minLength={8} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} className="mt-1" /></div>
            <div>
              <Label>Role</Label>
              <Select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))} className="mt-1">
                <option value="STAFF">Staff / Cashier</option>
                <option value="ADMIN">Admin / Owner</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Designation</Label><Input value={form.designation} onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))} className="mt-1" /></div>
            <div><Label>Max POS Discount %</Label><Input type="number" min="0" max="50" value={form.maxDiscountPercent} onChange={(e) => setForm((f) => ({ ...f, maxDiscountPercent: e.target.value }))} className="mt-1" /></div>
          </div>
          <div className="flex gap-4 text-xs">
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.canRespondWhatsapp} onChange={(e) => setForm((f) => ({ ...f, canRespondWhatsapp: e.target.checked }))} /> WhatsApp Desk</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.canProcessReturns} onChange={(e) => setForm((f) => ({ ...f, canProcessReturns: e.target.checked }))} /> Process Returns</label>
          </div>
          <Button type="submit" variant="gold" className="w-full">Create Employee</Button>
        </form>
      </Modal>

      <Modal open={Boolean(activityLogs)} onClose={() => setActivityLogs(null)} title={`Activity — ${activityLogs?.employee?.fullName || ''}`}>
        <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
          {(activityLogs?.logs || []).length === 0 ? (
            <p className="text-[#71717A]">No activity recorded yet.</p>
          ) : (
            activityLogs.logs.map((log) => (
              <div key={log.id} className="rounded-lg border p-2.5">
                <div className="flex justify-between font-semibold">
                  <span>{log.action}</span>
                  <span className="text-[#71717A]">{formatDateTime(log.createdAt)}</span>
                </div>
                <p className="mt-0.5 text-[#52525B]">{log.summary}</p>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
