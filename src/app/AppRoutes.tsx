import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { MainLayout } from '../components/layout/MainLayout';
import { DayPage } from '../pages/day/DayPage';
import { HomePage } from '../pages/home/HomePage';
import { JournalSetupPage } from '../pages/JournalSetupPage';
import { LoginPage } from '../pages/login/LoginPage';
import { NotificationsPage } from '../components/NotificationsPage';
import { MonthPage } from '../pages/MonthPage';
import { MomentsPage } from '../pages/MomentsPage';
import { SettingsPage } from '../pages/SettingsPage';
import { TryListPage } from '../pages/TryListPage';
import { VisionBoardPage } from '../pages/vision-board/VisionBoardPage';
import { WeekPage } from '../pages/WeekPage';
import { YearSummaryPage } from '../pages/YearSummaryPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/setup" element={<ProtectedRoute><JournalSetupPage /></ProtectedRoute>} />
      <Route path="/year" element={<ProtectedRoute><VisionBoardPage /></ProtectedRoute>} />
      <Route path="/vision-board" element={<Navigate to="/year" replace />} />

      <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />

      <Route element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>
        <Route path="/home" element={<HomePage />} />
        <Route path="/month" element={<MonthPage />} />
        <Route path="/week" element={<WeekPage />} />
        <Route path="/day" element={<DayPage />} />
        <Route path="/month-overview" element={<Navigate to="/month" replace />} />
        <Route path="/moments" element={<MomentsPage />} />
        <Route path="/try-list" element={<TryListPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/year-summary" element={<YearSummaryPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}