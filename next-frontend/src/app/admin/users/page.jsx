'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Clock, Edit, Eye, Mail, RefreshCw, Shield, Trash2, UserCheck, Users } from '@components/icons';
import { useToast } from '@/context/ToastContext';
import api from '@/services/api';
import AdminShell from '@components/admin/AdminShell';
import {
  AdminLoading,
  AdminKpi,
  AdminSection,
  AdminBadge,
  AdminIconButton,
  AdminEmptyState,
  AdminPager,
  AdminDialog,
} from '@components/admin/AdminUI';

function FactLabel({ icon: Icon, color, children }) {
  return <span className="inline-flex items-center gap-2"><Icon className="h-4 w-4" style={{ color }} aria-hidden="true" />{children}</span>;
}

const AdminUsersPage = () => {
  const { showToast } = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [modalUser, setModalUser] = useState(null);
  const [modalMode, setModalMode] = useState(null); // 'view' | 'edit'
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);

  const usersPerPage = 20;

  useEffect(() => {
    fetchUsers();
  }, [currentPage]);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: currentPage,
        limit: usersPerPage,
      });

      const response = await api.get(`/admin/users?${params}`);

      setUsers(response.data.data || []);
      setTotalPages(response.data.pagination?.pages || 1);
      setTotalUsers(response.data.pagination?.total || 0);
    } catch (error) {
      console.error('Error fetching users:', error);
      showToast('Failed to load users', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectUser = (userId) => {
    setSelectedUsers(prev =>
      prev.includes(userId)
        ? prev.filter(id => id !== userId)
        : [...prev, userId]
    );
  };

  const handleSelectAll = () => {
    if (selectedUsers.length === users.length) {
      setSelectedUsers([]);
    } else {
      setSelectedUsers(users.map(user => user._id));
    }
  };

  const handleBulkAction = async (action) => {
    if (selectedUsers.length === 0) {
      showToast('Please select users first', 'error');
      return;
    }

    try {
      await api.post('/admin/users/bulk-action', {
        userIds: selectedUsers,
        action
      });

      showToast(`${action} completed successfully`, 'success');
      setSelectedUsers([]);
      fetchUsers();
    } catch (error) {
      console.error(`Error performing ${action}:`, error);
      showToast(`Failed to ${action} users`, 'error');
    }
  };

  const openUserModal = (user, mode) => {
    setModalUser(user);
    setModalMode(mode);
    if (mode === 'edit') {
      setEditForm({
        name: user.name || '',
        email: user.email || '',
        role: user.role || 'user',
        isEmailVerified: user.isEmailVerified || false
      });
    }
  };

  const closeModal = () => {
    setModalUser(null);
    setModalMode(null);
    setEditForm({});
  };

  const handleSaveEdit = async () => {
    if (!modalUser) return;
    try {
      setSaving(true);
      await api.put(`/admin/users/${modalUser._id}`, editForm);
      showToast('User updated successfully', 'success');
      closeModal();
      fetchUsers();
    } catch (error) {
      console.error('Error updating user:', error);
      showToast('Failed to update user', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyUser = async (userId) => {
    try {
      await api.post(`/admin/users/${userId}/verify`);
      showToast('User verified successfully', 'success');
      fetchUsers();
      if (modalUser?._id === userId) {
        setModalUser(prev => prev ? { ...prev, isEmailVerified: true } : null);
      }
    } catch (error) {
      showToast('Failed to verify user', 'error');
    }
  };

  const handleDeleteUser = async (userId) => {
    try {
      await api.delete(`/admin/users/${userId}`);
      showToast('User deleted successfully', 'success');
      setDeleteConfirm(null);
      closeModal();
      fetchUsers();
    } catch (error) {
      showToast('Failed to delete user', 'error');
    }
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const getStatusBadge = (isEmailVerified) => (isEmailVerified ? 'success' : 'warning');

  const pageStats = useMemo(() => ({
    unverified: users.filter((u) => !u.isEmailVerified).length,
  }), [users]);

  const renderUserActions = (user) => (
    <div className="flex items-center max-[760px]:-mr-3 min-[761px]:justify-end">
      <AdminIconButton title="View" onClick={() => openUserModal(user, 'view')}>
        <Eye className="h-5 w-5" />
      </AdminIconButton>
      <AdminIconButton title="Edit" onClick={() => openUserModal(user, 'edit')}>
        <Edit className="h-5 w-5" />
      </AdminIconButton>
      {!user.isEmailVerified && (
        <AdminIconButton title="Verify" onClick={() => handleVerifyUser(user._id)}>
          <UserCheck className="h-5 w-5" style={{ color: 'var(--icon-success)' }} aria-hidden="true" />
        </AdminIconButton>
      )}
      <AdminIconButton title="Delete" tone="danger" onClick={() => setDeleteConfirm(user)}>
        <Trash2 className="h-5 w-5" />
      </AdminIconButton>
    </div>
  );

  const allSelected = selectedUsers.length === users.length && users.length > 0;

  if (loading && users.length === 0) {
    return (
      <AdminShell title="Users" subtitle="Manage accounts, roles, and verification.">
        <AdminLoading label="Loading users…" />
      </AdminShell>
    );
  }

  return (
    <AdminShell
      title="Users"
      subtitle="Manage accounts and email verification."
      actions={
        <button type="button" onClick={fetchUsers} disabled={loading} className="tv-btn tv-btn--sm">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      <div className="admin-stats">
        <AdminKpi label="Total accounts" value={totalUsers.toLocaleString()} />
        <AdminKpi label="On this page" value={users.length} hint={`Page ${currentPage} of ${totalPages}`} />
        <AdminKpi label="Unverified" value={pageStats.unverified} hint="On this page" />
      </div>

      {selectedUsers.length > 0 && (
        <div className="admin-note">
          <span className="font-medium">{selectedUsers.length} selected</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => handleBulkAction('verify')} className="tv-btn tv-btn--sm">
              Verify
            </button>
            <button type="button" onClick={() => handleBulkAction('delete')} className="tv-btn tv-btn--sm admin-danger">
              Delete
            </button>
          </div>
        </div>
      )}

      <AdminSection
        title="Accounts"
        description={
          totalUsers > 0
            ? `Showing ${((currentPage - 1) * usersPerPage) + 1}–${Math.min(currentPage * usersPerPage, totalUsers)} of ${totalUsers}`
            : 'No accounts yet'
        }
      >
        {users.length === 0 ? (
          <AdminEmptyState
            icon={Users}
            title="No users found"
            description="There are no user accounts to show."
          />
        ) : (
          <>
            <label className="admin-meta flex min-h-11 items-center gap-3.5 min-[761px]:hidden">
              <input type="checkbox" checked={allSelected} onChange={handleSelectAll} />
              Select all on page
            </label>

            {/* One table: rows on larger screens, stacked entries on phones */}
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-table__check">
                    <input type="checkbox" checked={allSelected} onChange={handleSelectAll} aria-label="Select all on page" />
                  </th>
                  <th>User</th>
                  <th>Status</th>
                  <th>Joined</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user._id}>
                    <td className="admin-table__check">
                      <input
                        type="checkbox"
                        checked={selectedUsers.includes(user._id)}
                        onChange={() => handleSelectUser(user._id)}
                        aria-label={user.name || user.email}
                      />
                    </td>
                    <td className="admin-table__user">
                      <p className="font-medium break-words">{user.name || 'No name'}</p>
                      <p className="admin-meta break-all">{user.email}</p>
                    </td>
                    <td className="admin-table__status">
                      <AdminBadge tone={getStatusBadge(user.isEmailVerified)}>
                        {user.isEmailVerified ? 'Verified' : 'Unverified'}
                      </AdminBadge>
                    </td>
                    <td className="admin-table__date" data-label="Joined">{formatDate(user.createdAt)}</td>
                    <td>{renderUserActions(user)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <AdminPager
              page={currentPage}
              totalPages={totalPages}
              onPrevious={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              onNext={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
            />
          </>
        )}
      </AdminSection>

      {modalUser && (
        <AdminDialog
          title={modalMode === 'edit' ? 'Edit User' : 'User Details'}
          subtitle={modalUser.email}
          onClose={closeModal}
          onBackdrop={closeModal}
        >
          {modalMode === 'view' ? (
            <>
              <div className="admin-facts">
                <div><FactLabel icon={Users} color="var(--icon-nature)">Name</FactLabel><p>{modalUser.name || 'No Name'}</p></div>
                <div><FactLabel icon={Mail} color="var(--icon-discovery)">Email</FactLabel><p>{modalUser.email}</p></div>
                <div><FactLabel icon={Shield} color="var(--icon-travel)">Role</FactLabel><p>{modalUser.role}</p></div>
                <div>
                  <FactLabel icon={UserCheck} color="var(--icon-success)">Status</FactLabel>
                  <AdminBadge tone={getStatusBadge(modalUser.isEmailVerified)}>
                    {modalUser.isEmailVerified ? 'Verified' : 'Unverified'}
                  </AdminBadge>
                </div>
                <div><FactLabel icon={Calendar} color="var(--icon-event)">Joined</FactLabel><p>{formatDate(modalUser.createdAt)}</p></div>
                {modalUser.lastActiveAt && (
                  <div><FactLabel icon={Clock} color="var(--icon-water)">Last Active</FactLabel><p>{formatDate(modalUser.lastActiveAt)}</p></div>
                )}
              </div>

              <div className="admin-dialog__actions">
                {!modalUser.isEmailVerified && (
                  <button type="button" onClick={() => handleVerifyUser(modalUser._id)} className="tv-btn tv-btn--sm tv-btn--go">
                    Verify
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { setModalMode('edit'); setEditForm({ name: modalUser.name || '', email: modalUser.email || '', role: modalUser.role || 'user', isEmailVerified: modalUser.isEmailVerified || false }); }}
                  className="tv-btn tv-btn--sm"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => { closeModal(); setDeleteConfirm(modalUser); }}
                  className="tv-btn tv-btn--sm admin-danger"
                >
                  Delete
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-5">
                <div>
                  <label className="admin-label" htmlFor="admin-user-name">Name</label>
                  <input
                    id="admin-user-name"
                    type="text"
                    value={editForm.name}
                    onChange={(e) => setEditForm(prev => ({ ...prev, name: e.target.value }))}
                    className="admin-field"
                  />
                </div>
                <div>
                  <label className="admin-label" htmlFor="admin-user-email">Email</label>
                  <input
                    id="admin-user-email"
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm(prev => ({ ...prev, email: e.target.value }))}
                    className="admin-field"
                  />
                </div>
                <div>
                  <label className="admin-label" htmlFor="admin-user-role">Role</label>
                  <select
                    id="admin-user-role"
                    value={editForm.role}
                    onChange={(e) => setEditForm(prev => ({ ...prev, role: e.target.value }))}
                    className="admin-field"
                  >
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
                  <span>
                    <span className="block font-medium">Email Verified</span>
                    <span className="admin-meta block">Mark email as verified</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={editForm.isEmailVerified}
                    onChange={(e) => setEditForm(prev => ({ ...prev, isEmailVerified: e.target.checked }))}
                    className="sr-only"
                  />
                  <span className="admin-switch" aria-hidden="true" />
                </label>
              </div>

              <div className="admin-dialog__actions">
                <button type="button" onClick={handleSaveEdit} disabled={saving} className="tv-btn tv-btn--sm tv-btn--go">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
                <button type="button" onClick={() => setModalMode('view')} className="tv-btn tv-btn--sm">
                  Cancel
                </button>
              </div>
            </>
          )}
        </AdminDialog>
      )}

      {deleteConfirm && (
        <AdminDialog title="Delete User?" onBackdrop={() => setDeleteConfirm(null)}>
          <p className="admin-meta">
            Are you sure you want to delete <strong className="break-all font-medium" style={{ color: 'var(--text-primary)' }}>{deleteConfirm.name || deleteConfirm.email}</strong>? This action cannot be undone.
          </p>
          <div className="admin-dialog__actions">
            <button type="button" onClick={() => setDeleteConfirm(null)} className="tv-btn tv-btn--sm">
              Cancel
            </button>
            <button type="button" onClick={() => handleDeleteUser(deleteConfirm._id)} className="tv-btn tv-btn--sm admin-danger">
              Delete
            </button>
          </div>
        </AdminDialog>
      )}
    </AdminShell>
  );
};

export default AdminUsersPage;
