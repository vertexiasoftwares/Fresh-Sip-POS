/**
 * Mock staff dataset for Fresh Sips POS Staff Management.
 * Structured cleanly for future Node.js / Express.js / MongoDB integration.
 */

export const STAFF_ROLES = ['Manager', 'Cashier', 'Sales Staff', 'Barista', 'Cleaner']

export const STAFF_STATUSES = ['Active', 'On Leave', 'Inactive']

export const INITIAL_STAFF = [
  {
    id: 'stf-1',
    name: 'Ahmed Khan',
    initials: 'AK',
    role: 'Manager',
    phone: '0301-1234567',
    status: 'Active',
    joinDate: 'Jan 10, 2025',
    avatarBg: 'bg-[#0f5a23]',
    photo: null,
  },
  {
    id: 'stf-2',
    name: 'Usman Tariq',
    initials: 'UT',
    role: 'Cashier',
    phone: '0321-7654321',
    status: 'Active',
    joinDate: 'Jan 12, 2025',
    avatarBg: 'bg-[#1b7a2f]',
    photo: null,
  },
  {
    id: 'stf-3',
    name: 'Ayesha Butt',
    initials: 'AB',
    role: 'Cashier',
    phone: '0312-9876543',
    status: 'Active',
    joinDate: 'Jan 13, 2025',
    avatarBg: 'bg-[#2e7d5b]',
    photo: null,
  },
  {
    id: 'stf-4',
    name: 'Bilal Hassan',
    initials: 'BH',
    role: 'Sales Staff',
    phone: '0333-1122334',
    status: 'Active',
    joinDate: 'Jan 15, 2025',
    avatarBg: 'bg-[#166534]',
    photo: null,
  },
  {
    id: 'stf-5',
    name: 'Fahad Ali',
    initials: 'FA',
    role: 'Barista',
    phone: '0345-5566778',
    status: 'On Leave',
    joinDate: 'Jan 16, 2025',
    avatarBg: 'bg-[#367a47]',
    photo: null,
  },
  {
    id: 'stf-6',
    name: 'Zainab Malik',
    initials: 'ZM',
    role: 'Sales Staff',
    phone: '0306-4455667',
    status: 'Active',
    joinDate: 'Jan 18, 2025',
    avatarBg: 'bg-[#14532d]',
    photo: null,
  },
  {
    id: 'stf-7',
    name: 'Danish Raza',
    initials: 'DR',
    role: 'Cashier',
    phone: '0311-7788990',
    status: 'Active',
    joinDate: 'Jan 20, 2025',
    avatarBg: 'bg-[#26734d]',
    photo: null,
  },
  {
    id: 'stf-8',
    name: 'Hamza Khan',
    initials: 'HK',
    role: 'Cleaner',
    phone: '0322-7788991',
    status: 'Active',
    joinDate: 'Jan 21, 2025',
    avatarBg: 'bg-[#1e6b38]',
    photo: null,
  },
]

export const INITIAL_STAFF_ACTIVITY = [
  {
    id: 'sa-1',
    type: 'add',
    text: 'New staff added: Ayesha Butt',
    initials: 'AB',
    avatarBg: 'bg-[#2e7d5b]',
    time: 'Jan 13, 2025 • 10:24 AM',
  },
  {
    id: 'sa-2',
    type: 'edit',
    text: 'Staff updated: Usman Tariq',
    initials: 'UT',
    avatarBg: 'bg-[#1b7a2f]',
    time: 'Jan 12, 2025 • 04:15 PM',
  },
  {
    id: 'sa-3',
    type: 'logout',
    text: 'Staff logged out: Fahad Ali',
    initials: 'FA',
    avatarBg: 'bg-[#367a47]',
    time: 'Jan 11, 2025 • 09:30 PM',
  },
]
