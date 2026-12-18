import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider, useData } from './context/DataContext';
import { Navbar, NavTab } from './components/Navbar';
import { Dashboard } from './components/Dashboard';
import { CustomersView } from './components/CustomersView';
import { MaintenanceView } from './components/MaintenanceView';
import { InventoryView } from './components/InventoryView';
import { CashFlowView } from './components/CashFlowView';
import { ReportsView, ReportTabType } from './components/ReportsView';
import { CatalogView, CatalogSubTab } from './components/CatalogView';
import { LoginView } from './components/LoginView';
import { PhoneCall, ShieldCheck, Sun } from 'lucide-react';
import { SolarLogo } from './components/SolarLogo';

const TAB_ORDER: NavTab[] = ['customers', 'dashboard', 'maintenance', 'inventory', 'cashflow', 'catalog', 'reports'];

function MainApp() {
  const { currentUser, loadingAuth, hasPermission, getUserPermissions, logout } = useAuth();
  const { isOnline } = useData();
  const [currentTab, setCurrentTab] = useState<NavTab>('customers');
  const [catalogSubTab, setCatalogSubTab] = useState<CatalogSubTab>('items');
  const [reportsSubTab, setReportsSubTab] = useState<ReportTabType>('ontime');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const prevUserIdRef = React.useRef<string | null>(null);

  const permKey = currentUser
    ? [...getUserPermissions(currentUser)].sort().join(',')
    : '';

  const canAccessTab = React.useCallback((tab: NavTab): boolean => {
    switch (tab) {
      case 'dashboard':
        return hasPermission('dashboard_view');
      case 'customers':
        return hasPermission('customer_view');
      case 'maintenance':
        return hasPermission('maintenance_schedule_view') || hasPermission('maintenance_record_view');
      case 'inventory':
        return hasPermission('inventory_view');
      case 'cashflow':
        return hasPermission('cashflow_view');
      case 'catalog':
        return hasPermission('catalog_view');
      case 'reports':
        return hasPermission('reports_view') || hasPermission('customer_pdf_view');
      default:
        return false;
    }
  }, [currentUser?.id, currentUser?.role, permKey]);

  const firstAllowedTab = React.useMemo<NavTab | null>(() => {
    if (!currentUser) return null;
    return TAB_ORDER.find(t => canAccessTab(t)) ?? null;
  }, [currentUser, canAccessTab]);

  const handleSelectTab = React.useCallback((tab: NavTab, subTab?: CatalogSubTab, reportTab?: ReportTabType) => {
    if (!canAccessTab(tab)) return;
    if (subTab && tab === 'catalog') {
      setCatalogSubTab(subTab);
    }
    if (tab === 'reports') {
      const canViewReports = hasPermission('reports_view');
      const canViewPdf = hasPermission('customer_pdf_view');
      if (reportTab === 'documents') {
        setReportsSubTab(canViewPdf ? 'documents' : 'ontime');
      } else if (reportTab) {
        setReportsSubTab(canViewReports ? reportTab : 'documents');
      } else {
        setReportsSubTab(canViewReports ? 'ontime' : 'documents');
      }
    }
    setCurrentTab(tab);
  }, [canAccessTab, currentUser?.id, currentUser?.role, permKey]);

  // Lắng nghe sự kiện chuyển tab từ các modul (ví dụ mở nhanh Danh mục Nhà cung cấp hoặc Thống kê chứng từ)
  React.useEffect(() => {
    const handleNavEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ tab: NavTab; subTab?: CatalogSubTab; reportTab?: ReportTabType }>;
      if (customEvent.detail?.tab) {
        handleSelectTab(customEvent.detail.tab, customEvent.detail.subTab, customEvent.detail.reportTab);
      }
    };
    window.addEventListener('navigate-tab', handleNavEvent);
    return () => window.removeEventListener('navigate-tab', handleNavEvent);
  }, [handleSelectTab]);

  // When user signs in, switches accounts, or has permissions changed, route strictly to an allowed tab
  React.useEffect(() => {
    if (!currentUser?.id) {
      prevUserIdRef.current = null;
      return;
    }
    const isNewLogin = currentUser.id !== prevUserIdRef.current;
    if (isNewLogin) {
      prevUserIdRef.current = currentUser.id;
      if (firstAllowedTab) {
        if (firstAllowedTab === 'reports') {
          setReportsSubTab(hasPermission('reports_view') ? 'ontime' : 'documents');
        }
        setCurrentTab(firstAllowedTab);
      }
    } else if (firstAllowedTab && !canAccessTab(currentTab)) {
      if (firstAllowedTab === 'reports') {
        setReportsSubTab(hasPermission('reports_view') ? 'ontime' : 'documents');
      }
      setCurrentTab(firstAllowedTab);
    }
  }, [currentUser?.id, permKey, firstAllowedTab, canAccessTab, currentTab]);

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white space-y-3">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-slate-400 font-semibold tracking-wider uppercase">
          Đang đồng bộ dữ liệu người dùng...
        </p>
      </div>
    );
  }

  if (!currentUser) {
    return <LoginView />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-800 font-sans selection:bg-emerald-100 selection:text-emerald-900">
      <Navbar
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
        isOnline={isOnline}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 py-2.5 sm:py-3 pb-10">
        {!firstAllowedTab ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-lg mx-auto shadow-2xs space-y-3 my-10">
            <div className="w-12 h-12 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-800">Tài khoản chưa được cấp quyền truy cập</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Tài khoản của bạn hiện chưa được Quản trị viên phân quyền sử dụng phân hệ nào. Vui lòng liên hệ Quản trị viên để được cấp quyền phù hợp.
            </p>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition"
            >
              Đăng xuất
            </button>
          </div>
        ) : (
          <>
            {currentTab === 'dashboard' && canAccessTab('dashboard') && (
              <Dashboard onNavigateToTab={(tab) => handleSelectTab(tab as NavTab)} />
            )}
            {currentTab === 'customers' && canAccessTab('customers') && <CustomersView />}
            {currentTab === 'maintenance' && canAccessTab('maintenance') && <MaintenanceView />}
            {currentTab === 'inventory' && canAccessTab('inventory') && <InventoryView />}
            {currentTab === 'cashflow' && canAccessTab('cashflow') && <CashFlowView />}
            {currentTab === 'catalog' && canAccessTab('catalog') && <CatalogView initialSubTab={catalogSubTab} />}
            {currentTab === 'reports' && canAccessTab('reports') && <ReportsView initialReportTab={reportsSubTab} />}
          </>
        )}
      </main>

      {/* Compact Clean Footer */}
      <footer className="bg-white border-t border-slate-200 py-3 text-xs text-slate-500 w-full mt-auto">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-center sm:text-left w-full">
          <div className="flex items-center gap-1.5 font-bold text-slate-700">
            <SolarLogo className="w-4 h-4 rounded-sm border-none shadow-none" />
            <span>3TGE SOLAR SYSTEM</span>
            <span className="text-[10px] text-slate-400 font-normal">| NĂNG LƯỢNG XANH - KIẾN TẠO TƯƠNG LAI</span>
          </div>

          <div className="flex items-center gap-4 text-[11px] text-slate-500">
            <span className="flex items-center gap-1 text-emerald-700 font-semibold">
              <PhoneCall className="w-3.5 h-3.5" /> Hotline: 0913.566.532
            </span>
            <span className="hidden sm:inline">•</span>
            <span>Đồng bộ Real-time</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <DataProvider>
        <MainApp />
      </DataProvider>
    </AuthProvider>
  );
}
