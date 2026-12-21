import { useState, useEffect, useCallback } from "react";
import { get } from "../services/api";

export interface DashboardStats {
  totalEleves: number;
  totalProfesseurs: number;
  totalClasses: number;
  tauxAbsenteisme: number;
  demandesEnAttente?: number;
}

export interface RecentActivity {
  id: string;
  type: "inscription" | "absence" | "note" | "evenement";
  message: string;
  date: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  type: "cours" | "reunion" | "examen" | "evenement";
}

interface UseDashboardReturn {
  stats: DashboardStats;
  activities: RecentActivity[];
  events: CalendarEvent[];
  loading: boolean;
  error: string;
}

export function useDashboard(
  _token: string,
  etablissementId?: string,
): UseDashboardReturn {
  const [stats, setStats] = useState<DashboardStats>({
    totalEleves: 0,
    totalProfesseurs: 0,
    totalClasses: 0,
    tauxAbsenteisme: 0,
  });
  const [activities, setActivities] = useState<RecentActivity[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const suffix = etablissementId
    ? `?etablissementId=${etablissementId}`
    : "";

  const fetchStats = useCallback(async () => {
    const data = await get<DashboardStats>(`/dashboard/stats${suffix}`);
    setStats(data);
  }, [suffix]);

  const fetchActivities = useCallback(async () => {
    const data = await get<RecentActivity[]>(`/dashboard/activities${suffix}`);
    setActivities(data);
  }, [suffix]);

  const fetchEvents = useCallback(async () => {
    const data = await get<CalendarEvent[]>(`/dashboard/events${suffix}`);
    setEvents(data);
  }, [suffix]);

  useEffect(() => {
    const loadAll = async () => {
      setLoading(true);
      setError("");
      try {
        await Promise.allSettled([fetchStats(), fetchActivities(), fetchEvents()]);
      } catch {
        setError("Erreur lors du chargement du tableau de bord");
      } finally {
        setLoading(false);
      }
    };
    loadAll();
  }, [fetchStats, fetchActivities, fetchEvents]);

  return { stats, activities, events, loading, error };
}
