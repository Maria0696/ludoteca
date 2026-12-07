import { BarChart3, CalendarDays, CirclePlay, Heart, House, Library, ListOrdered, Trophy } from "lucide-react";

export const NAV = [
  { href: "/", label: "Inicio", short: "Inicio", icon: House },
  { href: "/biblioteca", label: "Biblioteca", short: "Biblioteca", icon: Library },
  { href: "/logros", label: "Logros", short: "Logros", icon: Trophy },
  { href: "/sagas", label: "Sagas", short: "Sagas", icon: ListOrdered },
  { href: "/deseos", label: "Deseos", short: "Deseos", icon: Heart },
  { href: "/lanzamientos", label: "Lanzamientos", short: "Lanzamientos", icon: CalendarDays },
  { href: "/que-juego", label: "¿A qué juego?", short: "Jugar", icon: CirclePlay },
  { href: "/estadisticas", label: "Estadísticas", short: "Resumen", icon: BarChart3 },
] as const;

/**
 * En el móvil, la barra de abajo se queda con seis: a Sagas se llega desde la Biblioteca y a Logros desde el Resumen y
 * desde la ficha de cada juego. Lanzamientos, como «Estrenos», que cabe mejor.
 */
export const BOTTOM_NAV = NAV.filter((item) => !["/sagas", "/logros"].includes(item.href)).map((item) =>
  item.href === "/lanzamientos" ? { ...item, short: "Estrenos" } : item,
);

export function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/biblioteca") return pathname.startsWith("/biblioteca") || pathname.startsWith("/juego");
  return pathname.startsWith(href);
}
