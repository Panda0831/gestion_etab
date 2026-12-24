import { get } from "./api";
import { Periode } from "../types/evaluations";

export interface ReportingFilters {
  classeId?: string;
  matiereId?: string;
  periode?: Periode;
  numeroPeriode?: number;
  anneeScolaire?: string;
}

export interface ReportingRow {
  moyennes?: number[];
  moyenne: number;
  tauxReussite: number;
}

export interface ReportingClasse extends ReportingRow {
  classeId: string;
  nom: string;
  niveauNom: string;
  effectif: number;
}

export interface ReportingMatiere {
  matiereId: string;
  nom: string;
  coefficient: number;
  moyenne: number;
  tauxReussite: number;
  totalNotes: number;
}

export interface ReportingPeriode extends ReportingRow {
  periode: Periode;
  numeroPeriode: number;
}

export interface ReportingPedagogie {
  seuilRattrapage: number;
  resume: {
    moyenneGenerale: number;
    tauxReussite: number;
    totalEleves: number;
    totalNotes: number;
    totalEvaluations: number;
  };
  parClasse: ReportingClasse[];
  parMatiere: ReportingMatiere[];
  parPeriode: ReportingPeriode[];
}

export const getReportingPedagogie = (
  filters: ReportingFilters = {},
): Promise<ReportingPedagogie> => {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  const query = params.toString();
  return get<ReportingPedagogie>(
    `/reporting/pedagogie${query ? `?${query}` : ""}`,
  );
};
