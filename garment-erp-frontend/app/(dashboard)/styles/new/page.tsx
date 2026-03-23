'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  RadioGroup,
  RadioGroupItem,
} from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Buyer {
  id: string;
  company_name?: string;
  companyName?: string;
}

type Category = 'woven' | 'knit';
type Gender   = 'men' | 'women' | 'kids' | 'unisex';

interface ColorwayForm {
  colorName:   string;
  pantoneCode: string;
  hexCode:     string;
}

interface CreateStylePayload {
  styleName:    string;
  buyerId:      string;
  season?:      string;
  year?:        number;
  category:     Category;
  gender:       Gender;
  description?: string;
  colorways?: {
    colorName:    string;
    pantoneCode?: string;
    hexCode?:     string;
  }[];
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function NewStylePage() {
  const router = useRouter();

  const [styleName,   setStyleName]   = useState('');
  const [buyerId,     setBuyerId]     = useState('');
  const [season,      setSeason]      = useState('');
  const [year,        setYear]        = useState<number | ''>(new Date().getFullYear());
  const [category,    setCategory]    = useState<Category>('woven');
  const [gender,      setGender]      = useState<Gender>('men');
  const [description, setDescription] = useState('');
  const [colorways,   setColorways]   = useState<ColorwayForm[]>([
    { colorName: '', pantoneCode: '', hexCode: '#ffffff' },
  ]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // ── Fetch buyers ──────────────────────────────────────────────────────────
  const buyersQuery = useQuery<Buyer[]>({
    queryKey: ['buyers'],
    queryFn: async () => {
      // FIX: use apiFetch — sends Authorization: Bearer <token> automatically
      const res  = await apiFetch('/api/buyers');
      const json = await res.json();
      if (!res.ok || !json.success) return [];
      return json.data;
    },
  });

  // ── Create style mutation ─────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: async () => {
      const validationErrors: Record<string, string> = {};
      if (!styleName.trim()) validationErrors.styleName = 'Style name is required.';
      if (!buyerId)          validationErrors.buyerId   = 'Buyer is required.';
      if (!category)         validationErrors.category  = 'Category is required.';
      if (!gender)           validationErrors.gender    = 'Gender is required.';

      if (Object.keys(validationErrors).length > 0) {
        setErrors(validationErrors);
        throw new Error('Validation failed');
      }

      const payload: CreateStylePayload = {
        styleName: styleName.trim(),
        buyerId,
        category,
        gender,
      };

      if (season.trim())      payload.season      = season.trim();
      if (year)               payload.year        = Number(year);
      if (description.trim()) payload.description = description.trim();

      const filteredColorways = colorways.filter(
        (c) => c.colorName.trim() || c.pantoneCode.trim(),
      );
      if (filteredColorways.length > 0) {
        payload.colorways = filteredColorways.map((c) => ({
          colorName:   c.colorName.trim(),
          pantoneCode: c.pantoneCode.trim() || undefined,
          hexCode:     c.hexCode,
        }));
      }

      // FIX: use apiFetch — sends Authorization: Bearer <token> automatically
      const res  = await apiFetch('/api/styles', {
        method: 'POST',
        body:   JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Failed to create style');
      return json.data;
    },
    onSuccess: (style: { id: string }) => {
      toast.success('Style created successfully.');
      router.push(`/styles/${style.id}`);
    },
    onError: (error: Error) => {
      if (error.message === 'Validation failed') return;
      toast.error(error.message || 'Failed to create style.');
    },
  });

  // ── Colorway helpers ──────────────────────────────────────────────────────
  const handleAddColorway = () => {
    setColorways((prev) => [...prev, { colorName: '', pantoneCode: '', hexCode: '#ffffff' }]);
  };

  const handleRemoveColorway = (index: number) => {
    setColorways((prev) => prev.filter((_, i) => i !== index));
  };

  const handleColorwayChange = (
    index: number,
    field: keyof ColorwayForm,
    value: string,
  ) => {
    setColorways((prev) =>
      prev.map((c, i) => (i === index ? { ...c, [field]: value } : c)),
    );
  };

  const buyerOptions =
    buyersQuery.data?.map((b) => ({
      id:   b.id,
      name: b.companyName || b.company_name || 'Unknown',
    })) ?? [];

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Create Style</h1>
        <Button variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">

        {/* ── Left — main fields ─────────────────────────────────────────── */}
        <div className="space-y-4 rounded-md border bg-card p-4 lg:col-span-2">
          <div className="grid gap-4 md:grid-cols-2">

            {/* Style Name */}
            <div className="space-y-1">
              <Label htmlFor="styleName">Style Name *</Label>
              <Input
                id="styleName"
                value={styleName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  setStyleName(e.target.value);
                  setErrors((prev) => ({ ...prev, styleName: '' }));
                }}
              />
              {errors.styleName && (
                <p className="text-xs text-red-600">{errors.styleName}</p>
              )}
            </div>

            {/* Buyer */}
            <div className="space-y-1">
              <Label>Buyer *</Label>
              <Select
                value={buyerId}
                onValueChange={(v: string) => {
                  setBuyerId(v);
                  setErrors((prev) => ({ ...prev, buyerId: '' }));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select buyer" />
                </SelectTrigger>
                <SelectContent>
                  {buyerOptions.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.buyerId && (
                <p className="text-xs text-red-600">{errors.buyerId}</p>
              )}
            </div>

            {/* Season */}
            <div className="space-y-1">
              <Label htmlFor="season">Season</Label>
              <Input
                id="season"
                placeholder="SS25, AW24"
                value={season}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSeason(e.target.value)}
              />
            </div>

            {/* Year */}
            <div className="space-y-1">
              <Label htmlFor="year">Year</Label>
              <Input
                id="year"
                type="number"
                value={year}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setYear(e.target.value === '' ? '' : Number(e.target.value))
                }
              />
            </div>

            {/* Category */}
            <div className="space-y-1">
              <Label>Category *</Label>
              <RadioGroup
                value={category}
                onValueChange={(v: string) => {
                  setCategory(v as Category);
                  setErrors((prev) => ({ ...prev, category: '' }));
                }}
                className="flex flex-row gap-4"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="woven" id="cat-woven" />
                  <Label htmlFor="cat-woven">Woven</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="knit" id="cat-knit" />
                  <Label htmlFor="cat-knit">Knit</Label>
                </div>
              </RadioGroup>
              {errors.category && (
                <p className="text-xs text-red-600">{errors.category}</p>
              )}
            </div>

            {/* Gender */}
            <div className="space-y-1">
              <Label htmlFor="gender">Gender *</Label>
              <Select
                value={gender}
                onValueChange={(v: string) => {
                  setGender(v as Gender);
                  setErrors((prev) => ({ ...prev, gender: '' }));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="men">Men</SelectItem>
                  <SelectItem value="women">Women</SelectItem>
                  <SelectItem value="kids">Kids</SelectItem>
                  <SelectItem value="unisex">Unisex</SelectItem>
                </SelectContent>
              </Select>
              {errors.gender && (
                <p className="text-xs text-red-600">{errors.gender}</p>
              )}
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              rows={4}
              value={description}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                setDescription(e.target.value)
              }
            />
          </div>
        </div>

        {/* ── Right — colorways ──────────────────────────────────────────── */}
        <div className="space-y-4 rounded-md border bg-card p-4">
          <h2 className="text-sm font-medium">Colorways</h2>
          <p className="text-xs text-muted-foreground">
            Add one or more colorways. You can edit them later.
          </p>

          <div className="space-y-3">
            {colorways.map((c, index) => (
              <div
                key={index}
                className="flex flex-col gap-2 rounded border bg-background p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">Color {index + 1}</span>
                  {colorways.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveColorway(index)}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid gap-2 md:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Color Name</Label>
                    <Input
                      value={c.colorName}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        handleColorwayChange(index, 'colorName', e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Pantone Code</Label>
                    <Input
                      value={c.pantoneCode}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        handleColorwayChange(index, 'pantoneCode', e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Swatch</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        type="color"
                        className="h-9 w-12 p-1"
                        value={c.hexCode}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          handleColorwayChange(index, 'hexCode', e.target.value)
                        }
                      />
                      <Input
                        value={c.hexCode}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          handleColorwayChange(index, 'hexCode', e.target.value)
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddColorway}
            className="w-full"
          >
            + Add Color
          </Button>
        </div>
      </div>

      {/* Submit */}
      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button
          onClick={() => createMutation.mutate()}
          disabled={createMutation.isPending}
        >
          {createMutation.isPending ? 'Creating...' : 'Create Style'}
        </Button>
      </div>
    </div>
  );
}