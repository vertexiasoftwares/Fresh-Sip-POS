import React, { useMemo, useRef, useState } from 'react'
import {
  Users,
  Download,
  Plus,
  Star,
  Pause,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Search,
  Phone,
  Eye,
  Pencil,
  UserPlus,
  Save,
  Clock,
  LogOut,
  X,
  KeyRound,
  Power,
} from 'lucide-react'
import { INITIAL_STAFF_ACTIVITY } from '../data/staffData'
import { useAuth } from '../context/AuthContext'
import { apiFetch } from '../lib/api'
import { exportToExcel, exportToPdf } from '../utils/exportUtils'

const ROLE_OPTIONS = [
  { value: 'MANAGER', label: 'Manager' },
  { value: 'CASHIER', label: 'Cashier' },
  { value: 'STOCK_STAFF', label: 'Stock Staff' },
]

const STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'ON_LEAVE', label: 'On Leave' },
  { value: 'INACTIVE', label: 'Inactive' },
]

function formatRoleLabel(role) {
  if (role === 'OWNER') return 'Owner'
  if (role === 'MANAGER') return 'Manager'
  if (role === 'CASHIER') return 'Cashier'
  if (role === 'STOCK_STAFF') return 'Stock Staff'
  return role
}

function formatStatusLabel(status) {
  if (status === 'ACTIVE') return 'Active'
  if (status === 'ON_LEAVE') return 'On Leave'
  if (status === 'INACTIVE') return 'Inactive'
  return status
}

function Sparkline({ id, points, stroke = '#268337' }) {
  const width = 120
  const height = 40
  const max = Math.max(...points, 1)
  const min = Math.min(...points, 0)
  const range = Math.max(max - min, 1)

  const coords = points.map((val, idx) => {
    const x = (idx / Math.max(points.length - 1, 1)) * width
    const y = height - 4 - ((val - min) / range) * (height - 10)
    return { x, y }
  })

  let linePath = `M ${coords[0].x},${coords[0].y}`
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1]
    const curr = coords[i]
    const cx = (prev.x + curr.x) / 2
    linePath += ` C ${cx},${prev.y} ${cx},${curr.y} ${curr.x},${curr.y}`
  }
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="pointer-events-none h-10 w-[46%] overflow-visible"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`stf-spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#stf-spark-${id})`} />
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.72"
      />
    </svg>
  )
}

function makeInitials(name) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'ST'
  )
}

function StatusBadge({ status }) {
  if (status === 'On Leave') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1d9] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#b86e0c] whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-[#f59e0b]" />
        <span>On Leave</span>
      </span>
    )
  }
  if (status === 'Inactive') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef1ef] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4b5563] whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-[#9ca3af]" />
        <span>Inactive</span>
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ddf3e1] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#156d29] whitespace-nowrap">
      <span className="h-1.5 w-1.5 rounded-full bg-[#1fa03c]" />
      <span>Active</span>
    </span>
  )
}

export default function StaffPage({ searchQuery = '', onNotify }) {
  const { branches, user: currentUser } = useAuth()
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [activities, setActivities] = useState(INITIAL_STAFF_ACTIVITY)
  const [statusFilter, setStatusFilter] = useState('All')
  const [localSearch, setLocalSearch] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [viewMember, setViewMember] = useState(null)
  const [resetTarget, setResetTarget] = useState(null)
  const [newPassword, setNewPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    role: 'CASHIER',
    status: 'ACTIVE',
    allBranches: true,
    branchIds: [],
  })

  const nameInputRef = useRef(null)

  const loadStaff = React.useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiFetch('/api/staff')
      const mapped = (data.staff || []).map((u) => ({
        ...u,
        name: u.fullName,
        initials: makeInitials(u.fullName),
        roleLabel: formatRoleLabel(u.role),
        statusLabel: formatStatusLabel(u.status),
        joinDateLabel: new Date(u.joinDate).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        avatarBg:
          u.role === 'OWNER'
            ? 'bg-[#0b3d17]'
            : u.role === 'MANAGER'
              ? 'bg-[#0f5a23]'
              : 'bg-[#1b7a2f]',
      }))
      setStaff(mapped)
    } catch (err) {
      onNotify?.(err.message || 'Failed to load staff list.')
    } finally {
      setLoading(false)
    }
  }, [onNotify])

  React.useEffect(() => {
    loadStaff()
  }, [loadStaff])

  const counts = useMemo(() => {
    return {
      total: staff.length,
      active: staff.filter((s) => s.status === 'ACTIVE').length,
      onLeave: staff.filter((s) => s.status === 'ON_LEAVE').length,
      inactive: staff.filter((s) => s.status === 'INACTIVE').length,
      admins: staff.filter((s) => s.role === 'OWNER' || s.role === 'MANAGER').length,
    }
  }, [staff])

  const filteredStaff = useMemo(() => {
    const q = (localSearch || searchQuery).trim().toLowerCase()
    return staff.filter((member) => {
      const matchesStatus = statusFilter === 'All' || member.statusLabel === statusFilter
      const matchesQuery =
        !q ||
        member.name.toLowerCase().includes(q) ||
        member.username.toLowerCase().includes(q) ||
        member.roleLabel.toLowerCase().includes(q) ||
        (member.phone || '').toLowerCase().includes(q)
      return matchesStatus && matchesQuery
    })
  }, [staff, statusFilter, localSearch, searchQuery])

  const resetForm = () => {
    setEditingId(null)
    setForm({
      fullName: '',
      username: '',
      email: '',
      phone: '',
      password: '',
      role: 'CASHIER',
      status: 'ACTIVE',
      allBranches: true,
      branchIds: [],
    })
  }

  const handleStartAdd = () => {
    resetForm()
    nameInputRef.current?.focus()
  }

  const handleStartEdit = (member) => {
    if (member.role === 'OWNER' && member.id !== currentUser?.id) {
      onNotify?.('The Owner account is protected and cannot be edited by other staff.')
      return
    }
    setEditingId(member.id)
    setForm({
      fullName: member.fullName,
      username: member.username,
      email: member.email || '',
      phone: member.phone || '',
      password: '',
      role: member.role,
      status: member.status,
      allBranches: member.allBranches,
      branchIds: member.branchIds || [],
    })
    nameInputRef.current?.focus()
  }

  const toggleBranchSelection = (branchId) => {
    setForm((prev) => ({
      ...prev,
      branchIds: prev.branchIds.includes(branchId)
        ? prev.branchIds.filter((id) => id !== branchId)
        : [...prev.branchIds, branchId],
    }))
  }

  const handleSaveStaff = async (e) => {
    e.preventDefault()
    if (!form.fullName.trim()) {
      onNotify?.('Full name is required.')
      return
    }
    setSaving(true)
    try {
      if (editingId) {
        await apiFetch(`/api/staff/${editingId}`, {
          method: 'PATCH',
          body: {
            fullName: form.fullName.trim(),
            email: form.email.trim() || null,
            phone: form.phone.trim() || null,
            ...(form.role !== 'OWNER' ? { role: form.role } : {}),
            ...(form.role !== 'OWNER' ? { status: form.status } : {}),
            allBranches: form.allBranches,
            branchIds: form.allBranches ? [] : form.branchIds,
          },
        })
        onNotify?.(`Updated "${form.fullName.trim()}".`)
      } else {
        await apiFetch('/api/staff', {
          method: 'POST',
          body: {
            fullName: form.fullName.trim(),
            username: form.username.trim(),
            email: form.email.trim() || '',
            phone: form.phone.trim() || undefined,
            password: form.password,
            role: form.role,
            status: form.status,
            allBranches: form.allBranches,
            branchIds: form.allBranches ? [] : form.branchIds,
          },
        })
        setActivities((prev) => [
          {
            id: `sa-${Date.now()}`,
            type: 'add',
            text: `New staff added: ${form.fullName.trim()}`,
            initials: makeInitials(form.fullName),
            avatarBg: 'bg-[#0f5a23]',
            time: 'Just now',
          },
          ...prev.slice(0, 2),
        ])
        onNotify?.(`Added "${form.fullName.trim()}" to staff.`)
      }
      resetForm()
      await loadStaff()
    } catch (err) {
      onNotify?.(err.message || 'Failed to save staff member.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async (member) => {
    if (member.role === 'OWNER') {
      onNotify?.('Owner account cannot be deactivated.')
      return
    }
    const nextStatus = member.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    try {
      await apiFetch(`/api/staff/${member.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      })
      onNotify?.(
        `${member.fullName} is now ${nextStatus === 'ACTIVE' ? 'Active' : 'Inactive'}.`
      )
      await loadStaff()
    } catch (err) {
      onNotify?.(err.message || 'Failed to update status.')
    }
  }

  const handleResetPassword = async (e) => {
    e.preventDefault()
    if (!resetTarget || newPassword.length < 8) {
      onNotify?.('Password must be at least 8 characters.')
      return
    }
    try {
      await apiFetch(`/api/staff/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: { newPassword },
      })
      onNotify?.(`Password reset for ${resetTarget.fullName}.`)
      setResetTarget(null)
      setNewPassword('')
    } catch (err) {
      onNotify?.(err.message || 'Failed to reset password.')
    }
  }

  const getStaffRows = () =>
    staff.map((m) => ({
      Name: m.name,
      Username: m.username,
      Role: m.roleLabel,
      Phone: m.phone || '-',
      Status: m.statusLabel,
      JoinDate: m.joinDateLabel,
    }))

  const handleExportExcel = () => {
    exportToExcel('fresh-sip-staff.xlsx', getStaffRows(), 'Staff')
    onNotify?.('Staff list exported as Excel (.xlsx).')
  }

  const handleExportPdf = () => {
    exportToPdf({
      title: 'Fresh Sip — Staff Report',
      subtitle: 'Employee & permission directory',
      columns: [
        { key: 'Name', label: 'Name' },
        { key: 'Username', label: 'Username' },
        { key: 'Role', label: 'Role' },
        { key: 'Phone', label: 'Phone' },
        { key: 'Status', label: 'Status' },
        { key: 'JoinDate', label: 'Joined' },
      ],
      rows: getStaffRows(),
    })
  }

  const kpiCards = [
    {
      id: 'total',
      title: 'Total Staff',
      value: counts.total,
      change: '↑ +1 new',
      icon: Users,
      points: [16, 20, 18, 25, 29, 34, 41, 46],
    },
    {
      id: 'active',
      title: 'Active Staff',
      value: counts.active,
      change: '↑ +1',
      icon: Star,
      filled: true,
      points: [15, 19, 22, 21, 28, 35, 42, 47],
    },
    {
      id: 'leave',
      title: 'On Leave',
      value: counts.onLeave,
      change: '→ 0',
      neutral: true,
      icon: Pause,
      points: [14, 18, 20, 26, 25, 32, 36, 40],
    },
    {
      id: 'admin',
      title: 'Admin Staff',
      value: counts.admins,
      change: '↑ +0',
      icon: ShieldCheck,
      points: [16, 18, 21, 24, 29, 32, 39, 44],
    },
  ]

  return (
    <div className="w-full flex-1 space-y-4 px-4 pt-2 pb-6 sm:px-6 lg:px-7">
      {/* Page Title Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Users className="h-8 w-8 text-[#0f5a23]" strokeWidth={2.2} />
          <div>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight text-[#111827]">
              Staff Management
            </h1>
            <p className="text-[12px] font-medium text-[#4b5563]">
              Manage your employees and staff permissions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#0f5621] shadow-xs transition hover:bg-[#edf7ef]"
          >
            <Download className="h-4 w-4" strokeWidth={2.2} />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#0f5621] shadow-xs transition hover:bg-[#edf7ef]"
          >
            <Download className="h-4 w-4" strokeWidth={2.2} />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleStartAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0d4d1e] px-4 py-2 text-[13px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(13,77,30,0.65)] transition hover:bg-[#14652a]"
          >
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            <span>Add Staff</span>
          </button>
        </div>
      </div>

      {/* Pharmacy POS Style KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon
          return (
            <div
              key={card.id}
              className="relative flex h-32 flex-col justify-between overflow-hidden rounded-xl border border-gray-100 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="z-10 flex items-start justify-between">
                <div>
                  <p className="mb-1 text-xs font-semibold tracking-wide text-gray-500 uppercase">
                    {card.title}
                  </p>
                  <h3 className="text-2xl font-bold text-gray-900 tabular-nums">{card.value}</h3>
                </div>
                <div className="rounded-lg bg-[#edf7ef] p-2.5 text-[#1b7a2f]">
                  <Icon className="h-5 w-5" strokeWidth={2.2} />
                </div>
              </div>
              <p className="z-10 mt-2 text-xs font-medium text-[#1b7a2f]">{card.change}</p>
              <div className="pointer-events-none absolute -right-4 -bottom-4 h-20 w-20 rounded-full bg-[#edf7ef] opacity-60" />
            </div>
          )
        })}
      </section>

      {/* Main Content: Staff Table + Right Add/Edit Form & Activity */}
      <section className="flex flex-col gap-4 xl:flex-row xl:items-start">
        {/* LEFT: Staff Table Card */}
        <div className="dashboard-card flex min-w-0 flex-1 flex-col p-4 sm:p-5">
          {/* Filters + Search */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'All', label: `All Staff (${counts.total})`, dot: null },
                { id: 'Active', label: `Active (${counts.active})`, dot: 'bg-[#1fa03c]' },
                { id: 'On Leave', label: `On Leave (${counts.onLeave})`, dot: 'bg-[#f59e0b]' },
                { id: 'Inactive', label: `Inactive (${counts.inactive})`, dot: 'bg-[#9ca3af]' },
              ].map((pill) => {
                const isActive = statusFilter === pill.id
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition ${
                      isActive
                        ? 'border-[#126825] bg-[#126825] text-white'
                        : 'border-[#e6ede8] bg-[#f8faf8] text-[#1f2937] hover:bg-[#edf3ee]'
                    }`}
                  >
                    {pill.dot && <span className={`h-2 w-2 rounded-full ${pill.dot}`} />}
                    {pill.id === 'All' && <Users className="h-3.5 w-3.5" />}
                    <span>{pill.label}</span>
                  </button>
                )
              })}
            </div>

            <div className="relative w-full sm:w-52">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6b7280]" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search by name or role..."
                className="w-full rounded-full border border-[#e3eae5] bg-white py-1.5 pr-3 pl-8 text-[12px] text-[#111827] placeholder-[#6b7280] outline-none focus:border-[#1b7a2f]"
              />
            </div>
          </div>

          {/* Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full table-auto border-collapse text-left">
              <thead>
                <tr className="border-b border-[#edf2ee] text-[11px] font-bold text-[#1f2937]">
                  <th className="py-2.5 pr-1.5">#</th>
                  <th className="py-2.5 pr-1.5">Avatar</th>
                  <th className="py-2.5 pr-1.5">Name</th>
                  <th className="py-2.5 pr-1.5">Role</th>
                  <th className="py-2.5 pr-1.5">Phone</th>
                  <th className="py-2.5 pr-1.5">Status</th>
                  <th className="py-2.5 pr-1.5">Join Date</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eff3f0]">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[13px] text-[#6b7280]">
                      Loading staff...
                    </td>
                  </tr>
                ) : filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[13px] text-[#6b7280]">
                      No staff members match your search.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((member, idx) => (
                    <tr key={member.id} className="h-[48px] transition hover:bg-[#f7faf8]">
                      <td className="py-1.5 pr-1.5 text-[11.5px] font-medium text-[#4b5563]">
                        {idx + 1}
                      </td>
                      <td className="py-1.5 pr-1.5">
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-bold text-white ${member.avatarBg}`}
                        >
                          {member.initials}
                        </span>
                      </td>
                      <td className="py-1.5 pr-1.5 whitespace-nowrap">
                        <p className="text-[12px] font-semibold text-[#111827]">{member.name}</p>
                        <p className="text-[10px] text-[#6b7280]">@{member.username}</p>
                      </td>
                      <td className="py-1.5 pr-1.5 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                            member.role === 'OWNER' || member.role === 'MANAGER'
                              ? 'bg-[#0f5a23] text-white'
                              : 'bg-[#e3f4e6] text-[#156d29]'
                          }`}
                        >
                          {member.roleLabel}
                        </span>
                      </td>
                      <td className="py-1.5 pr-1.5 text-[11.5px] font-medium whitespace-nowrap text-[#374151]">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 text-[#156d29]" />
                          {member.phone || '—'}
                        </span>
                      </td>
                      <td className="py-1.5 pr-1.5 whitespace-nowrap">
                        <StatusBadge status={member.statusLabel} />
                      </td>
                      <td className="py-1.5 pr-1.5 text-[11.5px] font-medium whitespace-nowrap text-[#374151]">
                        {member.joinDateLabel}
                      </td>
                      <td className="py-1.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewMember(member)}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#1f2937] hover:bg-[#f2f7f3]"
                            aria-label="View staff"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(member)}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#1f2937] hover:bg-[#f2f7f3]"
                            aria-label="Edit staff"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(member)
                              setNewPassword('')
                            }}
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-[#e5ebe7] bg-white text-[#0f5a23] hover:bg-[#f2f7f3]"
                            aria-label="Reset password"
                            title="Reset password"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          {member.role !== 'OWNER' && (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(member)}
                              className={`flex h-6 w-6 items-center justify-center rounded-lg border ${
                                member.status === 'ACTIVE'
                                  ? 'border-[#f8dcdc] bg-[#fff6f6] text-[#d32f2f] hover:bg-[#fde8e8]'
                                  : 'border-[#cce6d0] bg-[#eff8f1] text-[#156d29] hover:bg-[#dff1e3]'
                              }`}
                              aria-label={member.status === 'ACTIVE' ? 'Deactivate staff' : 'Activate staff'}
                              title={member.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf2ee] pt-3">
            <p className="text-[12px] font-medium text-[#4b5563]">
              Showing {filteredStaff.length === 0 ? 0 : 1} to {filteredStaff.length} of{' '}
              {staff.length} staff members
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e3eae5] bg-white text-[#374151]"
                aria-label="Previous page"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0f5a23] text-[12px] font-semibold text-white">
                1
              </span>
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#e3eae5] bg-white text-[#374151]"
                aria-label="Next page"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: Add/Edit Staff Form + Recent Activity */}
        <aside className="flex w-full shrink-0 flex-col gap-4 xl:w-[300px] 2xl:w-[320px]">
          {/* Add New Staff Form Card */}
          <div className="dashboard-card p-4">
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-2.5">
              <div className="flex items-center gap-2">
                <UserPlus className="h-[18px] w-[18px] text-[#0f5a23]" strokeWidth={2.3} />
                <h2 className="text-[15px] font-bold text-[#111827]">
                  {editingId ? 'Edit Staff' : 'Add New Staff'}
                </h2>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-semibold text-[#6b7280] hover:text-[#111827]"
                >
                  Cancel
                </button>
              )}
            </div>

            <form className="mt-3 space-y-2.5" onSubmit={handleSaveStaff}>
              <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                Full Name <span className="text-[#c62828]">*</span>
                <input
                  ref={nameInputRef}
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                  placeholder="Enter staff name"
                  className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px] font-normal outline-none focus:border-[#1b7a2f]"
                />
              </label>

              {!editingId && (
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Username <span className="text-[#c62828]">*</span>
                  <input
                    type="text"
                    required
                    value={form.username}
                    onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                    placeholder="e.g. usman.cashier"
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px] font-normal outline-none focus:border-[#1b7a2f]"
                  />
                </label>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Phone Number
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="0300-1234567"
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px] font-normal outline-none focus:border-[#1b7a2f]"
                  />
                </label>
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Email
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px] font-normal outline-none focus:border-[#1b7a2f]"
                  />
                </label>
              </div>

              {!editingId && (
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Initial Password <span className="text-[#c62828]">*</span>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder="Min 8 characters"
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[12.5px] font-normal outline-none focus:border-[#1b7a2f]"
                  />
                </label>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Role <span className="text-[#c62828]">*</span>
                  <select
                    required
                    disabled={form.role === 'OWNER'}
                    value={form.role}
                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px] font-medium outline-none focus:border-[#1b7a2f] disabled:bg-[#f3f6f4]"
                  >
                    {form.role === 'OWNER' && <option value="OWNER">Owner</option>}
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-[11.5px] font-semibold text-[#1f2937]">
                  Status
                  <select
                    disabled={form.role === 'OWNER'}
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-[#dfe6e1] bg-white px-2.5 py-2 text-[12px] font-medium outline-none focus:border-[#1b7a2f] disabled:bg-[#f3f6f4]"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {form.role !== 'OWNER' && (
                <div className="rounded-xl border border-[#e7ede8] bg-[#f8faf8] p-2.5">
                  <label className="flex items-center gap-2 text-[11.5px] font-semibold text-[#1f2937]">
                    <input
                      type="checkbox"
                      checked={form.allBranches}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, allBranches: e.target.checked }))
                      }
                      className="rounded accent-[#0f5a23]"
                    />
                    <span>Access all branches</span>
                  </label>
                  {!form.allBranches && (
                    <div className="mt-2 space-y-1">
                      {branches.map((b) => (
                        <label
                          key={b.id}
                          className="flex items-center gap-2 text-[11px] font-medium text-[#374151]"
                        >
                          <input
                            type="checkbox"
                            checked={form.branchIds.includes(b.id)}
                            onChange={() => toggleBranchSelection(b.id)}
                            className="rounded accent-[#0f5a23]"
                          />
                          <span>{b.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f5a23] py-2.5 text-[13px] font-bold text-white shadow-[0_8px_18px_-8px_rgba(13,77,30,0.65)] transition hover:bg-[#166e29] disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{saving ? 'Saving...' : editingId ? 'Update Staff' : 'Save Staff'}</span>
              </button>
            </form>
          </div>

          {/* Recent Activity Card */}
          <div className="dashboard-card p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-[18px] w-[18px] text-[#0f5a23]" strokeWidth={2.2} />
                <h2 className="text-[15px] font-bold text-[#111827]">Recent Activity</h2>
              </div>
              <button
                type="button"
                onClick={() => onNotify?.('Showing latest staff activity.')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1f2937] hover:text-[#16742b]"
              >
                <span>View All</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="mt-3 divide-y divide-[#eff3f0]">
              {activities.map((act) => (
                <div key={act.id} className="flex items-center gap-2.5 py-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#edf7ef] text-[#156d29]">
                    {act.type === 'add' ? (
                      <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
                    ) : act.type === 'edit' ? (
                      <Pencil className="h-3 w-3" />
                    ) : (
                      <LogOut className="h-3 w-3" />
                    )}
                  </span>
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold text-white ${act.avatarBg}`}
                  >
                    {act.initials}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-semibold text-[#111827]">
                      {act.text}
                    </p>
                    <p className="text-[10px] text-[#6b7280]">{act.time}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </section>

      {/* View Staff Details Modal */}
      {viewMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          onClick={() => setViewMember(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h3 className="text-[16px] font-bold text-[#111827]">Staff Profile</h3>
              <button
                type="button"
                onClick={() => setViewMember(null)}
                className="rounded-lg p-1 text-[#6b7280] hover:bg-[#f3f6f4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 flex flex-col items-center text-center">
              {viewMember.photo ? (
                <img
                  src={viewMember.photo}
                  alt={viewMember.name}
                  className="h-16 w-16 rounded-full object-cover"
                />
              ) : (
                <span
                  className={`flex h-16 w-16 items-center justify-center rounded-full text-[20px] font-extrabold text-white ${viewMember.avatarBg}`}
                >
                  {viewMember.initials}
                </span>
              )}
              <p className="mt-2.5 text-[16px] font-bold text-[#111827]">{viewMember.name}</p>
              <span className="mt-1 rounded-full bg-[#e3f4e6] px-3 py-0.5 text-[11.5px] font-semibold text-[#156d29]">
                {viewMember.roleLabel}
              </span>
            </div>
            <div className="mt-4 space-y-2 rounded-xl bg-[#f7faf8] p-3 text-[12.5px]">
              <div className="flex justify-between">
                <span className="text-[#6b7280]">Username</span>
                <span className="font-semibold text-[#111827]">@{viewMember.username}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6b7280]">Phone</span>
                <span className="font-semibold text-[#111827]">{viewMember.phone || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6b7280]">Status</span>
                <StatusBadge status={viewMember.statusLabel} />
              </div>
              <div className="flex justify-between">
                <span className="text-[#6b7280]">Join Date</span>
                <span className="font-semibold text-[#111827]">{viewMember.joinDateLabel}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          onClick={() => setResetTarget(null)}
        >
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-sm rounded-2xl border border-[#e6ede8] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#edf2ee] pb-3">
              <h3 className="text-[16px] font-bold text-[#111827]">
                Reset Password — {resetTarget.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1 text-[#6b7280] hover:bg-[#f3f6f4]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="mt-4 block text-[12px] font-semibold text-[#1f2937]">
              New Password (min 8 characters)
              <input
                type="password"
                required
                minLength={8}
                autoFocus
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#dfe6e1] px-3 py-2 text-[13px] outline-none focus:border-[#1b7a2f]"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-xl border border-[#dfe6e1] px-3.5 py-2 text-[12.5px] font-semibold text-[#374151]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0d4d1e] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#14652a]"
              >
                Reset Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
