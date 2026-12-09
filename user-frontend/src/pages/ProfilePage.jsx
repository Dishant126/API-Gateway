import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Package, Save, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usersApi } from '../services/api';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [directoryProfile, setDirectoryProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [department, setDepartment] = useState('Customer');
  const [fullName, setFullName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);

  const loadDirectoryProfile = useCallback(async () => {
    if (!user?.email) return;
    setLoadingProfile(true);
    try {
      const res = await usersApi.list({ search: user.email });
      const exact = (res.data.data || []).find(
        (u) => u.email?.toLowerCase() === user.email.toLowerCase()
      );
      if (exact) {
        setDirectoryProfile(exact);
        setFullName(exact.fullName);
        setDepartment(exact.department || 'Engineering');
      } else {
        setDirectoryProfile(null);
        setFullName(user.name);
      }
    } catch {
      // Directory profile fetch is supplementary
    } finally {
      setLoadingProfile(false);
    }
  }, [user?.email, user?.name]);

  useEffect(() => {
    loadDirectoryProfile();
  }, [loadDirectoryProfile]);

  const handleSaveDirectoryProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (directoryProfile?._id) {
        const res = await usersApi.update(directoryProfile._id, {
          fullName,
          department,
        });
        setDirectoryProfile(res.data.data);
        showToast('User Service profile updated via API Gateway', 'success');
      } else {
        const res = await usersApi.create({
          fullName,
          email: user.email,
          department,
          role: 'Member',
          status: 'active',
        });
        setDirectoryProfile(res.data.data);
        showToast('User Service profile created via API Gateway', 'success');
      }
    } catch (err) {
      showToast(err.friendlyMessage || 'Failed to save directory profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Account &amp; Profile</h1>
          <p className="text-xs text-slate-500">
            Authenticated via <code>/api/auth/me</code> and synced with{' '}
            <code>/gateway/users</code>
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Gateway Auth Account */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{user?.name}</h2>
              <p className="text-xs text-slate-500">{user?.email}</p>
            </div>
          </div>

          <dl className="space-y-2.5 border-t border-slate-100 pt-4 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Account Role</dt>
              <dd className="font-semibold capitalize text-slate-900">{user?.role}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Status</dt>
              <dd className="font-semibold text-emerald-600">
                {user?.isActive ? 'Active' : 'Inactive'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Member Since</dt>
              <dd className="text-slate-700">
                {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'N/A'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Last Login</dt>
              <dd className="text-slate-700">
                {user?.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'N/A'}
              </dd>
            </div>
          </dl>

          <div className="pt-2">
            <Link
              to="/orders"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Package className="h-4 w-4 text-indigo-600" />
              View My Order History
            </Link>
          </div>
        </div>

        {/* User Service Profile */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">User Service Profile</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
              <ShieldCheck className="h-3 w-3" />
              /gateway/users
            </span>
          </div>

          {loadingProfile ? (
            <div className="h-36 animate-pulse rounded-xl bg-slate-100" />
          ) : (
            <form onSubmit={handleSaveDirectoryProfile} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Department / Organization
                </label>
                <input
                  type="text"
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {saving
                  ? 'Saving...'
                  : directoryProfile
                    ? 'Update Directory Profile'
                    : 'Sync Profile to User Service'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
