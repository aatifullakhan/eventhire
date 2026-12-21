import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import type { Vendor, VendorRequest } from "@/lib/types";
import { StarRating } from "@/components/StarRating";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/EmptyState";

const CATEGORY_LABELS: Record<string, string> = {
  venue: "Venue",
  catering: "Catering",
  decoration: "Decoration",
  photography: "Photography",
  sound: "Sound",
  equipment: "Equipment rental",
};

// Browsable for clients and companies: venue, catering, decoration, photography, sound, equipment.
export function VendorBrowser() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string>("");
  const [city, setCity] = useState("");
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [requested, setRequested] = useState<Set<string>>(new Set());

  async function load() {
    setLoading(true);
    try {
      const res = await api.listVendors({ category: category || undefined, city: city || undefined, limit: 50 });
      setVendors(res.items);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function requestQuote(vendorId: string) {
    try {
      await api.requestVendorQuote(vendorId, { message: messageDrafts[vendorId] ?? "" });
      setRequested((prev) => new Set(prev).add(vendorId));
      toast.success("Quote request sent.");
    } catch {
      toast.error("Could not send the request.");
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4">
          <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
            <div>
              <Label>Category</Label>
              <Select value={category || "any"} onValueChange={(v) => setCategory(v === "any" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any category</SelectItem>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>City</Label>
              <Input placeholder="e.g. Bengaluru" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <Button onClick={load} className="gap-1">
              <Search className="h-4 w-4" /> Search
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <ListSkeleton />
      ) : vendors.length === 0 ? (
        <EmptyState title="No vendors match your search" description="Try a different category or city." />
      ) : (
        vendors.map((v) => (
          <Card key={v.id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{v.name}</CardTitle>
                <Badge variant="outline">{CATEGORY_LABELS[v.category] ?? v.category}</Badge>
              </div>
              <CardDescription>
                {v.city} {v.priceRange ? `· ${v.priceRange}` : ""} · <StarRating rating={v.rating} count={v.ratingCount} />
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {v.description && <p className="text-sm">{v.description}</p>}
              {requested.has(v.id) ? (
                <Badge>Quote requested</Badge>
              ) : (
                <div className="flex gap-2">
                  <Input
                    placeholder="Message (optional)"
                    value={messageDrafts[v.id] ?? ""}
                    onChange={(e) => setMessageDrafts((p) => ({ ...p, [v.id]: e.target.value }))}
                  />
                  <Button onClick={() => requestQuote(v.id)}>Request quote</Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}

// Company-facing: list a vendor service it offers, and manage incoming quote requests.
export function CompanyVendorPanel() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [requests, setRequests] = useState<VendorRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [category, setCategory] = useState("venue");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [city, setCity] = useState("");
  const [priceRange, setPriceRange] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [responseDrafts, setResponseDrafts] = useState<Record<string, { quoteAmount: string; responseMessage: string }>>({});

  async function load() {
    setLoading(true);
    try {
      const [v, r] = await Promise.all([api.myVendors(), api.myVendorIncomingRequests()]);
      setVendors(v);
      setRequests(r);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createVendor(e: React.FormEvent) {
    e.preventDefault();
    if (!name) return;
    try {
      await api.createVendor({ category, name, description, city, priceRange, contactPhone });
      toast.success("Vendor listing created.");
      setName("");
      setDescription("");
      setCity("");
      setPriceRange("");
      setContactPhone("");
      setShowForm(false);
      load();
    } catch {
      toast.error("Could not create the listing.");
    }
  }

  async function respond(requestId: string, status: "quoted" | "declined" | "booked") {
    const draft = responseDrafts[requestId] ?? { quoteAmount: "", responseMessage: "" };
    try {
      await api.respondToVendorRequest(requestId, {
        status,
        quoteAmount: draft.quoteAmount ? Number(draft.quoteAmount) : undefined,
        responseMessage: draft.responseMessage,
      });
      toast.success("Response sent.");
      load();
    } catch {
      toast.error("Could not respond.");
    }
  }

  if (loading) return <ListSkeleton />;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-medium">Your vendor listings</h3>
          <Button size="sm" variant="outline" onClick={() => setShowForm((s) => !s)}>
            {showForm ? "Cancel" : "List a vendor service"}
          </Button>
        </div>
        {showForm && (
          <Card className="mb-3">
            <CardContent className="pt-4">
              <form onSubmit={createVendor} className="space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <Label>Category</Label>
                    <Select value={category} onValueChange={setCategory}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Name</Label>
                    <Input value={name} onChange={(e) => setName(e.target.value)} required />
                  </div>
                </div>
                <div>
                  <Label>Description</Label>
                  <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <Label>City</Label>
                    <Input value={city} onChange={(e) => setCity(e.target.value)} />
                  </div>
                  <div>
                    <Label>Price range</Label>
                    <Input placeholder="e.g. ₹50k - ₹1L" value={priceRange} onChange={(e) => setPriceRange(e.target.value)} />
                  </div>
                  <div>
                    <Label>Contact phone</Label>
                    <Input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
                  </div>
                </div>
                <Button type="submit">Create listing</Button>
              </form>
            </CardContent>
          </Card>
        )}
        {vendors.length === 0 ? (
          <EmptyState title="No vendor listings yet" description="List a venue, catering, decor, or other service to be found by clients." />
        ) : (
          <div className="space-y-2">
            {vendors.map((v) => (
              <Card key={v.id}>
                <CardContent className="pt-4 flex items-center justify-between">
                  <div>
                    <p className="font-medium">{v.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {CATEGORY_LABELS[v.category]} · {v.city}
                    </p>
                  </div>
                  <StarRating rating={v.rating} count={v.ratingCount} />
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <div>
        <h3 className="font-medium mb-2">Incoming quote requests</h3>
        {requests.length === 0 ? (
          <EmptyState title="No quote requests yet" description="Requests for your vendor listings will show up here." />
        ) : (
          <div className="space-y-2">
            {requests.map((r) => (
              <Card key={r.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{r.vendor?.name}</CardTitle>
                    <Badge variant={r.status === "booked" ? "gold" : r.status === "declined" ? "outline" : "secondary"}>{r.status}</Badge>
                  </div>
                  {r.message && <CardDescription>{r.message}</CardDescription>}
                </CardHeader>
                {r.status === "pending" && (
                  <CardContent className="space-y-2">
                    <div className="grid sm:grid-cols-[140px_1fr] gap-2">
                      <Input
                        type="number"
                        placeholder="Quote ₹"
                        value={responseDrafts[r.id]?.quoteAmount ?? ""}
                        onChange={(e) => setResponseDrafts((p) => ({ ...p, [r.id]: { responseMessage: p[r.id]?.responseMessage ?? "", quoteAmount: e.target.value } }))}
                      />
                      <Input
                        placeholder="Response message"
                        value={responseDrafts[r.id]?.responseMessage ?? ""}
                        onChange={(e) => setResponseDrafts((p) => ({ ...p, [r.id]: { quoteAmount: p[r.id]?.quoteAmount ?? "", responseMessage: e.target.value } }))}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => respond(r.id, "quoted")}>
                        Send quote
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => respond(r.id, "declined")}>
                        Decline
                      </Button>
                    </div>
                  </CardContent>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
