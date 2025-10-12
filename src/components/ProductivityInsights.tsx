import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

interface Task {
  id: string;
  status: string;
  completed_at: string | null;
  created_at: string;
  priority: number;
}

export default function ProductivityInsights() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState({
    completedToday: 0,
    completedThisWeek: 0,
    pendingTasks: 0,
    completionRate: 0,
    streak: 0,
  });

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      const allTasks = await invoke<Task[]>("get_tasks", {
        status: null,
        limit: 10000,
        offset: 0,
      });
      setTasks(allTasks);
      calculateStats(allTasks);
    } catch (error) {
      console.error("Failed to load stats:", error);
    }
  };

  const calculateStats = (allTasks: Task[]) => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay()); // Start of week (Sunday)

    const completedToday = allTasks.filter(
      (t) =>
        t.status === "done" &&
        t.completed_at &&
        new Date(t.completed_at) >= todayStart
    ).length;

    const completedThisWeek = allTasks.filter(
      (t) =>
        t.status === "done" &&
        t.completed_at &&
        new Date(t.completed_at) >= weekStart
    ).length;

    const pendingTasks = allTasks.filter((t) => t.status === "pending").length;

    const totalTasks = allTasks.length;
    const completedTasks = allTasks.filter((t) => t.status === "done").length;
    const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 0;

    // Calculate streak (consecutive days with at least one completed task)
    let streak = 0;
    const checkDate = new Date(todayStart);

    while (true) {
      const dayStart = new Date(checkDate);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      const hasCompletedTask = allTasks.some(
        (t) =>
          t.status === "done" &&
          t.completed_at &&
          new Date(t.completed_at) >= dayStart &&
          new Date(t.completed_at) < dayEnd
      );

      if (hasCompletedTask) {
        streak++;
        checkDate.setDate(checkDate.getDate() - 1);
      } else {
        break;
      }

      // Prevent infinite loop - cap at 365 days
      if (streak > 365) break;``
    }

    setStats({
      completedToday,
      completedThisWeek,
      pendingTasks,
      completionRate,
      streak,
    });
  };

  return (
    <div className="card">
      <div className="pb-4 mb-4 border-b border-border-subtle">
        <h2 className="text-lg font-semibold text-text-primary">Productivity Insights</h2>
        <p className="text-xs text-text-tertiary mt-1">Your progress at a glance</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Completed Today */}
        <div className="bg-success/5 border border-success/20 rounded-lg p-3">
          <div className="text-2xl font-bold text-success mb-1">{stats.completedToday}</div>
          <div className="text-xs text-text-secondary">Completed Today</div>
        </div>

        {/* This Week */}
        <div className="bg-info/5 border border-info/20 rounded-lg p-3">
          <div className="text-2xl font-bold text-info mb-1">{stats.completedThisWeek}</div>
          <div className="text-xs text-text-secondary">This Week</div>
        </div>

        {/* Pending Tasks */}
        <div className="bg-warning/5 border border-warning/20 rounded-lg p-3">
          <div className="text-2xl font-bold text-warning mb-1">{stats.pendingTasks}</div>
          <div className="text-xs text-text-secondary">Pending Tasks</div>
        </div>

        {/* Completion Rate */}
        <div className="bg-accent/5 border border-accent/20 rounded-lg p-3">
          <div className="text-2xl font-bold text-accent mb-1">{stats.completionRate.toFixed(0)}%</div>
          <div className="text-xs text-text-secondary">Completion Rate</div>
        </div>
      </div>

      {/* Streak */}
      {stats.streak > 0 && (
        <div className="mt-4 p-3 bg-gradient-to-r from-accent/10 to-success/10 border border-accent/20 rounded-lg">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium text-text-primary">
                🔥 {stats.streak} Day Streak!
              </div>
              <div className="text-xs text-text-tertiary mt-0.5">
                Keep it up! Complete a task today to maintain your streak.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Motivational Message */}
      <div className="mt-4 p-3 bg-bg-tertiary rounded-lg text-center">
        <p className="text-xs text-text-secondary">
          {stats.completedToday === 0
            ? "Start your day by completing your first task! 💪"
            : stats.completedToday < 3
            ? "Great start! Keep the momentum going! 🚀"
            : stats.completedToday < 5
            ? "You're crushing it today! 🎯"
            : "Amazing productivity! You're on fire! 🔥"}
        </p>
      </div>
    </div>
  );
}
