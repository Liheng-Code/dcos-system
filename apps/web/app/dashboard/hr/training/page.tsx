"use client";

import { useEffect, useState } from "react";
import { listTrainingCertificatesByExpiryDateToAndExpiryDateFrom, listTrainingRecords, listTrainingRecordsOrderedByEnrollmentDate } from "@/lib/hr/hr-queries";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Award } from "lucide-react";
import { format } from "date-fns";

interface TrainingRecord {
  id: string;
  enrollment_date: string;
  completion_date: string;
  status: string;
  score: number;
  profiles: {
    full_name: string;
    employee_id: string;
  };
  training_courses: {
    course_name: string;
    provider: string;
    duration_hours: number;
  };
}

interface TrainingCertificate {
  id: string;
  certification_name: string;
  issuing_body: string;
  issue_date: string;
  expiry_date: string;
  status: string;
  profiles: {
    full_name: string;
    employee_id: string;
  };
}

export default function TrainingPage() {
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [certificates, setCertificates] = useState<TrainingCertificate[]>([]);
  const [stats, setStats] = useState({
    total_trainings: 0,
    completed: 0,
    in_progress: 0,
    expiring_certs: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

    // Fetch training record statistics
    listTrainingRecords()
      .then(({ data }) => {
        if (data) {
          const completed = data.filter((r) => r.status === "completed").length;
          const inProgress = data.filter((r) => r.status === "in_progress").length;

          setStats((prev) => ({
            ...prev,
            total_trainings: data.length,
            completed,
            in_progress: inProgress,
          }));
        }
      });

    // Fetch recent training records
    listTrainingRecordsOrderedByEnrollmentDate()
      .then(({ data }) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (data) setRecords(data as any);
      });

    // Fetch certificates expiring within 30 days
    listTrainingCertificatesByExpiryDateToAndExpiryDateFrom(thirtyDaysFromNow.toISOString().split("T")[0], new Date().toISOString().split("T")[0], `
        id,
        certification_name,
        issuing_body,
        issue_date,
        expiry_date,
        status,
        profiles(full_name, employee_id)
      `)
      .then(({ data }) => {
        if (data) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          setCertificates(data as any);
          setStats((prev) => ({ ...prev, expiring_certs: data.length }));
        }
        setLoading(false);
      });
  }, []);

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-status-complete-bg text-status-complete-fg";
      case "in_progress":
        return "bg-status-ontrack-bg text-status-ontrack-fg";
      case "enrolled":
        return "bg-status-live-bg text-status-live-fg";
      case "failed":
        return "bg-status-blocked-bg text-status-blocked-fg";
      default:
        return "bg-surface-page text-text-body";
    }
  };

  const getCertStatusColor = (status: string) => {
    switch (status) {
      case "active":
        return "bg-status-ontrack-bg text-status-ontrack-fg";
      case "expired":
        return "bg-status-blocked-bg text-status-blocked-fg";
      case "pending_renewal":
        return "bg-status-atrisk-bg text-status-atrisk-fg";
      default:
        return "bg-surface-page text-text-body";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Training management</h2>
          <p className="text-muted-foreground">Manage employee training and certifications</p>
        </div>
        <Button className="gap-2">
          <Plus className="h-4 w-4" /> New Training
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total trainings</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats.total_trainings}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Completed</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats.completed}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">In Progress</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{stats.in_progress}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Certs Expiring (30d)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-status-atrisk-fg">{stats.expiring_certs}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Training records</CardTitle>
            <CardDescription>Recent training enrollments and completions</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground">Loading records...</p>
              </div>
            ) : records.length === 0 ? (
              <div className="text-center py-8">
                <Award className="h-12 w-12 text-muted-foreground/50 mx-auto mb-2" />
                <p className="text-muted-foreground">No training records found</p>
              </div>
            ) : (
              <div className="space-y-3">
                {records.slice(0, 5).map((record) => (
                  <div key={record.id} className="flex items-center justify-between border border-border rounded-lg p-3 text-sm">
                    <div className="flex-1">
                      <p className="font-medium">{record.profiles.full_name}</p>
                      <p className="text-xs text-muted-foreground">{record.training_courses.course_name}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {record.score && <span className="text-xs font-medium">{record.score}/100</span>}
                      <Badge className={`text-xs ${getStatusColor(record.status)}`}>
                        {record.status.replace(/_/g, " ").toUpperCase()}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expiring certifications</CardTitle>
            <CardDescription>Certificates expiring within 30 days</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground">Loading certificates...</p>
              </div>
            ) : certificates.length === 0 ? (
              <div className="text-center py-8">
                <Award className="h-12 w-12 text-muted-foreground/50 mx-auto mb-2" />
                <p className="text-muted-foreground">No expiring certificates</p>
              </div>
            ) : (
              <div className="space-y-3">
                {certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="flex items-center justify-between border border-status-atrisk-line bg-status-atrisk-bg rounded-lg p-3 text-sm"
                  >
                    <div className="flex-1">
                      <p className="font-medium">{cert.profiles.full_name}</p>
                      <p className="text-xs text-muted-foreground">{cert.certification_name}</p>
                      <p className="text-xs text-status-atrisk-fg mt-1">
                        Expires: {format(new Date(cert.expiry_date), "dd MMM yyyy")}
                      </p>
                    </div>
                    <Badge className={`text-xs ${getCertStatusColor(cert.status)}`}>
                      {cert.status.replace(/_/g, " ").toUpperCase()}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
