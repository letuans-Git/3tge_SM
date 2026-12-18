import React, { useState, useEffect } from 'react';
import { 
  Users, 
  CalendarClock, 
  Boxes, 
  Wallet, 
  BarChart3, 
  ShieldCheck, 
  LogOut, 
  Menu, 
  X, 
  PhoneCall, 
  ChevronRight,
  ChevronDown,
  Sliders,
  UserCheck,
  FolderTree,
  WalletCards,
  Building2,
  FileCheck,
  FolderOpen
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { PermissionAction } from '../types/permissions';
import { UserManagementModal } from './UserManagementModal';
import { PWAInstallButton } from './PWAInstallButton';
import { CatalogSubTab } from './CatalogView';
import { ReportTabType } from './ReportsView';

export type NavTab = 'dashboard' | 'customers' | 'maintenance' | 'inventory' | 'cashflow' | 'catalog' | 'reports';

interface NavbarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab, subTab?: CatalogSubTab, reportTab?: ReportTabType) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  isOnline: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onSelectTab,
  mobileMenuOpen,
  setMobileMenuOpen,
  isOnline
}) => {
  const { currentUser, users, logout, hasPermission } = useAuth();
  const [isUserMgmtOpen, setIsUserMgmtOpen] = useState(false);
  const [catalogDropdownOpen, setCatalogDropdownOpen] = useState(false);
  const [reportsDropdownOpen, setReportsDropdownOpen] = useState(false);
  const dropdownTimeoutRef = React.useRef<any>(null);
  const reportsTimeoutRef = React.useRef<any>(null);

  const canViewDashboard = hasPermission('dashboard_view');
  const canViewReports = hasPermission('reports_view');
  const canViewPdf = hasPermission('customer_pdf_view');
  const canAccessMaintenance = hasPermission('maintenance_schedule_view') || hasPermission('maintenance_record_view');
  const canViewUsers = hasPermission('users_view');
  const canManageUsers = canViewUsers || hasPermission('roles_configure');

  useEffect(() => {
    if (!canManageUsers && isUserMgmtOpen) {
      setIsUserMgmtOpen(false);
    }
  }, [canManageUsers, isUserMgmtOpen]);

  const canShowNavItem = (id: NavTab): boolean => {
    switch (id) {
      case 'dashboard':
        return canViewDashboard;
      case 'customers':
        return hasPermission('customer_view');
      case 'maintenance':
        return canAccessMaintenance;
      case 'inventory':
        return hasPermission('inventory_view');
      case 'cashflow':
        return hasPermission('cashflow_view');
      case 'catalog':
        return hasPermission('catalog_view');
      case 'reports':
        return canViewReports || canViewPdf;
      default:
        return false;
    }
  };

  const handleMouseEnterCatalog = () => {
    if (dropdownTimeoutRef.current) clearTimeout(dropdownTimeoutRef.current);
    setCatalogDropdownOpen(true);
  };

  const handleMouseLeaveCatalog = () => {
    dropdownTimeoutRef.current = setTimeout(() => {
      setCatalogDropdownOpen(false);
    }, 200);
  };

  const handleMouseEnterReports = () => {
    if (reportsTimeoutRef.current) clearTimeout(reportsTimeoutRef.current);
    setReportsDropdownOpen(true);
  };

  const handleMouseLeaveReports = () => {
    reportsTimeoutRef.current = setTimeout(() => {
      setReportsDropdownOpen(false);
    }, 200);
  };

  const navItems: { 
    id: NavTab; 
    label: string; 
    icon: React.ReactNode; 
    requiredPerm: PermissionAction;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <BarChart3 className="w-4 h-4" />, requiredPerm: 'dashboard_view' },
    { id: 'customers', label: 'Khách hàng', icon: <Users className="w-4 h-4" />, requiredPerm: 'customer_view' },
    { id: 'maintenance', label: 'Lịch & Bảo trì', icon: <CalendarClock className="w-4 h-4" />, requiredPerm: 'maintenance_schedule_view' },
    { id: 'inventory', label: 'Xuất Nhập Tồn', icon: <Boxes className="w-4 h-4" />, requiredPerm: 'inventory_view' },
    { id: 'cashflow', label: 'Thu Chi & Quỹ', icon: <Wallet className="w-4 h-4" />, requiredPerm: 'cashflow_view' },
    { id: 'catalog', label: 'Danh mục', icon: <FolderTree className="w-4 h-4" />, requiredPerm: 'catalog_view' },
    { id: 'reports', label: 'Báo cáo & Thống kê', icon: <BarChart3 className="w-4 h-4" />, requiredPerm: 'reports_view' },
  ];

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'admin':
        return <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-1.5 py-0.5 rounded border border-emerald-300">Admin</span>;
      case 'technician':
        return <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-1.5 py-0.5 rounded border border-blue-300">Kỹ thuật</span>;
      case 'cskh':
        return <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-1.5 py-0.5 rounded border border-amber-300">CSKH</span>;
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs w-full">
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 lg:px-6">
          <div className="flex items-center justify-between h-16">
            {/* Logo & Brand */}
            <div className="flex items-center gap-3">
              <div 
                onClick={() => { if (canViewDashboard) onSelectTab('dashboard'); }} 
                className={`flex items-center gap-2.5 group ${canViewDashboard ? 'cursor-pointer' : 'cursor-default'}`}
              >
                <img 
                  src="/logo-vuong.png" 
                  alt="3TGE Logo" 
                  className="w-9 h-9 rounded-lg shadow-2xs border border-slate-200/80 group-hover:scale-105 transition-transform shrink-0" 
                />
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-xl tracking-tight bg-linear-to-r from-emerald-700 via-teal-700 to-cyan-700 bg-clip-text text-transparent">
                      3TGE
                    </span>
                    <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200/60 font-semibold px-1 rounded">SOLAR</span>
                  </div>
                  <p className="text-[9px] font-semibold tracking-wider text-slate-500 hidden sm:block uppercase">
                    Năng Lượng Xanh - Kiến Tạo Tương Lai
                  </p>
                </div>
              </div>
            </div>

            {/* Desktop Navigation Links (Checked with dynamic granular permission) */}
            <nav className="hidden lg:flex items-center gap-1">
              {navItems.map((item) => {
                if (!canShowNavItem(item.id)) {
                  return null;
                }
                const isActive = currentTab === item.id;

                if (item.id === 'catalog') {
                  return (
                    <div 
                      key={item.id} 
                      className="relative"
                      onMouseEnter={handleMouseEnterCatalog}
                      onMouseLeave={handleMouseLeaveCatalog}
                    >
                      <button
                        onClick={() => {
                          onSelectTab('catalog');
                          setCatalogDropdownOpen(false);
                        }}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold transition-all ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 shadow-2xs font-bold'
                            : 'text-slate-600 hover:text-emerald-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className={isActive ? 'text-emerald-600' : 'text-slate-400'}>{item.icon}</span>
                        <span>{item.label}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform text-slate-400 ${catalogDropdownOpen ? 'rotate-180 text-emerald-600' : ''}`} />
                      </button>

                      {/* Dropdown Menu for Catalog */}
                      {catalogDropdownOpen && (
                        <div className="absolute top-full left-0 mt-1 w-64 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                          <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                            Menu Danh Mục Nghiệp Vụ
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTab('catalog', 'items');
                              setCatalogDropdownOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/60 flex items-center gap-2.5 transition"
                          >
                            <Boxes className="w-4 h-4 text-emerald-600" />
                            <div>
                              <div className="font-bold text-slate-800">1. Vật Tư Hàng Hóa</div>
                              <div className="text-[10px] text-slate-400 font-normal">Quản lý Inverter, Pin, PV, ĐVT & Đơn giá</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTab('catalog', 'expenses');
                              setCatalogDropdownOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/60 flex items-center gap-2.5 transition"
                          >
                            <WalletCards className="w-4 h-4 text-emerald-600" />
                            <div>
                              <div className="font-bold text-slate-800">2. Danh Mục Chi Phí</div>
                              <div className="text-[10px] text-slate-400 font-normal">Các khoản chi hạch toán sổ quỹ & tiền mặt</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTab('catalog', 'suppliers');
                              setCatalogDropdownOpen(false);
                            }}
                            className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/60 flex items-center gap-2.5 transition"
                          >
                            <Building2 className="w-4 h-4 text-emerald-600" />
                            <div>
                              <div className="font-bold text-slate-800">3. Nhà Cung Cấp</div>
                              <div className="text-[10px] text-slate-400 font-normal">Đối tác phân phối thiết bị, MST & SĐT</div>
                            </div>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                if (item.id === 'reports') {
                  return (
                    <div 
                      key={item.id} 
                      className="relative"
                      onMouseEnter={handleMouseEnterReports}
                      onMouseLeave={handleMouseLeaveReports}
                    >
                      <button
                        onClick={() => {
                          onSelectTab('reports', undefined, canViewReports ? 'ontime' : 'documents');
                          setReportsDropdownOpen(false);
                        }}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold transition-all ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 shadow-2xs font-bold'
                            : 'text-slate-600 hover:text-emerald-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className={isActive ? 'text-emerald-600' : 'text-slate-400'}>{item.icon}</span>
                        <span>{canViewReports ? item.label : 'Hóa đơn mua vào NCC'}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform text-slate-400 ${reportsDropdownOpen ? 'rotate-180 text-emerald-600' : ''}`} />
                      </button>

                      {/* Dropdown Menu for Reports */}
                      {reportsDropdownOpen && (
                        <div className="absolute top-full left-0 mt-1 w-72 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                          <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                            <span>{canViewReports ? 'Báo Cáo & Thống Kê 3TGE' : 'Chứng Từ Hóa Đơn 3TGE'}</span>
                            {canViewPdf && (
                              <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                                Chứng từ PDF
                              </span>
                            )}
                          </div>

                          {/* Nổi bật: Thư mục Hóa Đơn Mua Vào NCC theo tháng */}
                          {canViewPdf && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectTab('reports', undefined, 'documents');
                                setReportsDropdownOpen(false);
                              }}
                              className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:text-amber-800 hover:bg-amber-50/70 flex items-center gap-2.5 transition border-b border-slate-50"
                            >
                              <div className="p-1.5 bg-amber-100 text-amber-800 rounded-lg shrink-0">
                                <FolderOpen className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                  <span>Thư Mục HĐ Mua Vào NCC</span>
                                  <span className="text-[9px] font-bold text-amber-800 bg-amber-100/70 px-1 rounded border border-amber-300">
                                    Theo tháng
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 font-normal">
                                  Mỗi tháng 1 thư mục hóa đơn mua vào từ nhà cung cấp
                                </div>
                              </div>
                            </button>
                          )}

                          {canViewReports && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTab('reports', undefined, 'ontime');
                                  setReportsDropdownOpen(false);
                                }}
                                className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/60 flex items-center gap-2.5 transition"
                              >
                                <CalendarClock className="w-4 h-4 text-emerald-600" />
                                <div>
                                  <div className="font-bold text-slate-800">1. Đúng Hạn & Quá Hạn Bảo Dưỡng</div>
                                  <div className="text-[10px] text-slate-400 font-normal">Cảnh báo trạm quá hạn, chu kỳ +180 ngày</div>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTab('reports', undefined, 'technician');
                                  setReportsDropdownOpen(false);
                                }}
                                className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/60 flex items-center gap-2.5 transition"
                              >
                                <UserCheck className="w-4 h-4 text-emerald-600" />
                                <div>
                                  <div className="font-bold text-slate-800">2. Năng Suất Kỹ Thuật Viên</div>
                                  <div className="text-[10px] text-slate-400 font-normal">Số phiếu hoàn thành & đang xử lý</div>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTab('reports', undefined, 'brands');
                                  setReportsDropdownOpen(false);
                                }}
                                className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:text-emerald-700 hover:bg-emerald-50/60 flex items-center gap-2.5 transition"
                              >
                                <BarChart3 className="w-4 h-4 text-emerald-600" />
                                <div>
                                  <div className="font-bold text-slate-800">3. Hãng Thiết Bị & Công Suất</div>
                                  <div className="text-[10px] text-slate-400 font-normal">Thống kê Inverter, Pin lưu trữ & KW</div>
                                </div>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectTab(item.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-all ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-700 shadow-2xs font-bold'
                        : 'text-slate-600 hover:text-emerald-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className={isActive ? 'text-emerald-600' : 'text-slate-400'}>{item.icon}</span>
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* User Profile, Manage Permissions button & Logout */}
            <div className="flex items-center gap-2 sm:gap-3">
              {/* Install PWA button for Desktop & Mobile shortcuts */}
              <div className="hidden sm:block">
                <PWAInstallButton compact />
              </div>

              {/* Cloud Firestore Shared Data live indicator */}
              <div 
                className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100/90 border border-slate-200 text-[10.5px] font-semibold text-slate-700"
                title="Hệ thống đang kết nối và đồng bộ dữ liệu dùng chung Real-time trên Cloud Firestore"
              >
                <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                <span>Dữ liệu dùng chung Real-time</span>
              </div>

              {/* User Management & Permissions button for Admins or users with permission */}
              {canManageUsers && (
                <button
                  onClick={() => setIsUserMgmtOpen(true)}
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition shadow-2xs"
                  title="Quản lý tài khoản người dùng và phân quyền hệ thống"
                >
                  <Users className="w-4 h-4 text-emerald-600" />
                  <span>Quản Lý Người Dùng</span>
                </button>
              )}

              {/* Current user pill */}
              <div className="flex items-center gap-2 pl-1">
                <div className="text-right hidden sm:block">
                  <div className="text-xs font-bold text-slate-800 leading-tight">
                    {currentUser?.fullName.split(' - ')[0] || currentUser?.username}
                  </div>
                  <div className="flex items-center justify-end gap-1 mt-0.5">
                    {currentUser && getRoleBadge(currentUser.role)}
                  </div>
                </div>

                <button
                  onClick={logout}
                  title="Đăng xuất khỏi hệ thống"
                  className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition border border-transparent hover:border-rose-200"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

              {/* Mobile Hamburger Button */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white/98 w-full animate-in slide-in-from-top-2 duration-150">
            <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 pt-3 pb-5 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div>
                  <div className="text-xs font-bold text-slate-800">{currentUser?.fullName}</div>
                  <div className="text-[10px] text-slate-500">Username: <span className="font-mono font-bold text-emerald-700">{currentUser?.username}</span></div>
                </div>
                <div>
                  {currentUser && getRoleBadge(currentUser.role)}
                </div>
              </div>

              {/* Install App on mobile shortcut */}
              <div className="pt-0.5">
                <PWAInstallButton />
              </div>

              {canManageUsers && (
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setIsUserMgmtOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-emerald-50 text-emerald-800 font-bold rounded-lg border border-emerald-300 text-xs"
                >
                  <Users className="w-4 h-4 text-emerald-600" />
                  Quản Lý Người Dùng & Phân Quyền{canViewUsers ? ` (${users.length} Users)` : ''}
                </button>
              )}

              <div className="space-y-1">
                {navItems.map((item) => {
                  if (!canShowNavItem(item.id)) {
                    return null;
                  }
                  const isActive = currentTab === item.id;

                  if (item.id === 'catalog') {
                    return (
                      <div key={item.id} className="space-y-1">
                        <button
                          onClick={() => {
                            onSelectTab('catalog');
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700 font-bold'
                              : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className={isActive ? 'text-emerald-600' : 'text-slate-400'}>{item.icon}</span>
                            <span>{item.label}</span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        {/* Indented Subcategories on Mobile */}
                        <div className="pl-6 pr-2 py-1 space-y-1 border-l-2 border-emerald-200 ml-4">
                          <button
                            onClick={() => {
                              onSelectTab('catalog', 'items');
                              setMobileMenuOpen(false);
                            }}
                            className="w-full flex items-center justify-between py-1.5 px-2 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:bg-slate-50 rounded"
                          >
                            <span className="flex items-center gap-2">
                              <Boxes className="w-3.5 h-3.5 text-emerald-600" />
                              1. Vật Tư Hàng Hóa
                            </span>
                            <ChevronRight className="w-3 h-3 text-slate-300" />
                          </button>
                          <button
                            onClick={() => {
                              onSelectTab('catalog', 'expenses');
                              setMobileMenuOpen(false);
                            }}
                            className="w-full flex items-center justify-between py-1.5 px-2 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:bg-slate-50 rounded"
                          >
                            <span className="flex items-center gap-2">
                              <WalletCards className="w-3.5 h-3.5 text-emerald-600" />
                              2. Danh Mục Chi Phí
                            </span>
                            <ChevronRight className="w-3 h-3 text-slate-300" />
                          </button>
                          <button
                            onClick={() => {
                              onSelectTab('catalog', 'suppliers');
                              setMobileMenuOpen(false);
                            }}
                            className="w-full flex items-center justify-between py-1.5 px-2 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:bg-slate-50 rounded"
                          >
                            <span className="flex items-center gap-2">
                              <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                              3. Danh Mục Nhà Cung Cấp
                            </span>
                            <ChevronRight className="w-3 h-3 text-slate-300" />
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (item.id === 'reports') {
                    return (
                      <div key={item.id} className="space-y-1">
                        <button
                          onClick={() => {
                            onSelectTab('reports', undefined, canViewReports ? 'ontime' : 'documents');
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700 font-bold'
                              : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className={isActive ? 'text-emerald-600' : 'text-slate-400'}>{item.icon}</span>
                            <span>{canViewReports ? item.label : 'Hóa đơn mua vào NCC'}</span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>

                        {/* Indented Subcategories for Reports on Mobile */}
                        <div className="pl-6 pr-2 py-1 space-y-1 border-l-2 border-indigo-200 ml-4">
                          {canViewPdf && (
                            <button
                              onClick={() => {
                                onSelectTab('reports', undefined, 'documents');
                                setMobileMenuOpen(false);
                              }}
                              className="w-full flex items-center justify-between py-1.5 px-2 text-xs font-bold text-amber-800 hover:bg-amber-50/80 bg-amber-50/50 rounded transition"
                            >
                              <span className="flex items-center gap-2">
                                <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                                <span>Thư Mục HĐ Mua Vào NCC</span>
                              </span>
                              <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded font-extrabold border border-amber-200">
                                Theo Tháng
                              </span>
                            </button>
                          )}
                          {canViewReports && (
                            <button
                              onClick={() => {
                                onSelectTab('reports', undefined, 'ontime');
                                setMobileMenuOpen(false);
                              }}
                              className="w-full flex items-center justify-between py-1.5 px-2 text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:bg-slate-50 rounded"
                            >
                              <span className="flex items-center gap-2">
                                <CalendarClock className="w-3.5 h-3.5 text-emerald-600" />
                                Báo Cáo Bảo Dưỡng
                              </span>
                              <ChevronRight className="w-3 h-3 text-slate-300" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 font-bold'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className={isActive ? 'text-emerald-600' : 'text-slate-400'}>{item.icon}</span>
                        <span>{item.label}</span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className="w-full py-2 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold rounded-lg text-xs flex items-center justify-center gap-2 border border-rose-200"
                >
                  <LogOut className="w-4 h-4" />
                  Đăng Xuất Khỏi Hệ Thống
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* User Management & Permission Matrix Modal */}
      {isUserMgmtOpen && canManageUsers && (
        <UserManagementModal
          isOpen={isUserMgmtOpen}
          onClose={() => setIsUserMgmtOpen(false)}
        />
      )}
    </>
  );
};
