import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { Checkout, STORE_PRODUCTS, STORE_RULES } from "@tapioo/shared";
import { api } from "./api";

export interface Order {
  id: string;
  pubId: string;
  items: { productId: string; color: string; size: string | null; qty: number; unit: number; total: number }[];
  customDesign: boolean;
  googleUrl: string;
  shipping: Checkout["shipping"];
  subtotal: number;
  discount: number;
  designFee: number;
  shippingFee: number;
  total: number;
  currency: string;
  status: "awaiting_payment" | "paid" | "failed" | "shipped" | "cancelled";
  paidAt: string | null;
  createdAt: string;
}

export const catalogQuery = queryOptions({
  queryKey: ["store", "catalog"],
  queryFn: () => api<{ products: typeof STORE_PRODUCTS; rules: typeof STORE_RULES; currency: string; paymentsEnabled: boolean }>("/store/catalog"),
  staleTime: 5 * 60_000,
});
export const ordersQuery = queryOptions({ queryKey: ["store", "orders"], queryFn: () => api<{ orders: Order[] }>("/store/orders").then((r) => r.orders) });
export const orderQuery = (id: string) =>
  queryOptions({
    queryKey: ["store", "orders", id],
    queryFn: () => api<{ order: Order }>(`/store/orders/${id}`).then((r) => r.order),
    // Paymob confirms by a server callback a few seconds after the redirect back.
    refetchInterval: (q) => (q.state.data?.status === "awaiting_payment" && q.state.dataUpdateCount < 20 ? 3000 : false),
  });

export function usePlaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Checkout) => api<{ order: Order; checkoutUrl: string | null; paymentsEnabled: boolean }>("/store/orders", { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["store", "orders"] }),
  });
}
