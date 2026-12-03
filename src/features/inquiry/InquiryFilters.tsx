'use client'

import { useEffect, useState } from 'react'
import { Btn, FilterChip, FilterPanel, Input, SearchBar } from '@/components/ui'
import { FormDropdown } from '@/components/FormDropdown'
import { DateFilterInput } from '@/components/DateFilterInput'
import { VehicleFilterSelects } from '@/components/VehicleFilterSelects'
import type { InquirySourceOption } from './sourceMaster'
import type { InquiryLocationOption } from './locationMaster'
import { formatIndianNumberInput, normalizeIntegerInput } from '@/lib/listFormatters'
import { inquiryStatusLabel } from './queries'

type QuickFilter = 'active' | 'overdue' | 'today' | 'upcoming' | 'activity' | 'newUnattended' | 'all'

type CarMakeMaster = { pkMakeId: number; make: string | null }
type CarModelMaster = { pkModelId: number; model: string | null }
type CarVariantMaster = { pkVariantId: number; variant: string | null }

type InquiryFiltersProps = {
  search: string
  source: string
  locationId: string
  location: string
  subStatus: string
  makeId: string
  modelId: string
  variantId: string
  followUpDate: string
  inquiryDate: string
  visitedDate: string
  budgetMin: string
  budgetMax: string
  classification: string
  status: string
  quickFilter: QuickFilter
  isRoutePending: boolean
  hasActiveFilters: boolean
  sourceOptions: InquirySourceOption[]
  locationOptions: InquiryLocationOption[]
  subStatusSuggestions: string[]
  makes: CarMakeMaster[]
  models: CarModelMaster[]
  variants: CarVariantMaster[]
  classifications: readonly string[]
  statuses: readonly string[]
  onSearchChange: (value: string) => void
  onSourceChange: (value: string) => void
  onLocationIdChange: (value: string) => void
  onLocationChange: (value: string) => void
  onSubStatusChange: (value: string) => void
  onMakeChange: (value: string) => void
  onModelChange: (value: string) => void
  onVariantChange: (value: string) => void
  onFollowUpDateChange: (value: string) => void
  onInquiryDateChange: (value: string) => void
  onVisitedDateChange: (value: string) => void
  onBudgetApply: (budgetMin: string, budgetMax: string) => void
  onClassificationChange: (value: string) => void
  onStatusChange: (value: string) => void
  onQuickFilterChange: (value: QuickFilter) => void
  onReset: () => void
}

export function InquiryFilters({
  search,
  source,
  locationId,
  location,
  subStatus,
  makeId,
  modelId,
  variantId,
  followUpDate,
  inquiryDate,
  visitedDate,
  budgetMin,
  budgetMax,
  classification,
  status,
  quickFilter,
  isRoutePending,
  hasActiveFilters,
  sourceOptions,
  locationOptions,
  subStatusSuggestions,
  makes,
  models,
  variants,
  classifications,
  statuses,
  onSearchChange,
  onSourceChange,
  onLocationIdChange,
  onLocationChange,
  onSubStatusChange,
  onMakeChange,
  onModelChange,
  onVariantChange,
  onFollowUpDateChange,
  onInquiryDateChange,
  onVisitedDateChange,
  onBudgetApply,
  onClassificationChange,
  onStatusChange,
  onQuickFilterChange,
  onReset,
}: InquiryFiltersProps) {
  const [expanded, setExpanded] = useState(false)
  const [draftBudgetMin, setDraftBudgetMin] = useState(budgetMin)
  const [draftBudgetMax, setDraftBudgetMax] = useState(budgetMax)

  useEffect(() => { setDraftBudgetMin(budgetMin) }, [budgetMin])
  useEffect(() => { setDraftBudgetMax(budgetMax) }, [budgetMax])

  return (
    <FilterPanel>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-gray-900">Filters</div>
          <div className="text-xs text-gray-500">Use any combination below. Export will follow the same filters.</div>
        </div>
        <button type="button" onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-controls="inquiry-filter-fields" className="min-h-11 shrink-0 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-gray-700 lg:hidden">{expanded ? 'Hide filters' : 'More filters'}</button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" aria-label="Quick inquiry filters">
        {([
          ['active', 'Active'], ['newUnattended', 'New / Unattended Lead'], ['overdue', 'Overdue'], ['today', 'Today'], ['upcoming', 'Upcoming'], ['activity', 'Newest Activity'], ['all', 'All Inquiries'],
        ] as const).map(([value, label]) => (
          <FilterChip key={value} onClick={() => onQuickFilterChange(value)} className="min-h-11 sm:min-h-0" disabled={isRoutePending} active={quickFilter === value}>
            {label}
          </FilterChip>
        ))}
      </div>

      {quickFilter === 'newUnattended' && <p className="mb-4 text-xs text-gray-500">Today&apos;s inquiries and earlier Open leads with no recorded follow-up, oldest first. Unattended leads stay here regardless of age.</p>}

        <div className="mb-3 flex min-w-0 flex-col gap-1">
          <label className="text-xs font-medium text-gray-600">Search</label>
          <SearchBar value={search} onChange={onSearchChange} placeholder="Name, mobile, email, source, vehicle..." disabled={isRoutePending} />
        </div>
      <div id="inquiry-filter-fields" className={`${expanded ? 'grid' : 'hidden lg:grid'} min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0`}>
        <FormDropdown label="Source" value={source === 'All' ? '' : source} options={sourceOptions.map(item => ({ value: item.code, label: item.displayName }))} placeholder="All Sources" allowClear disabled={isRoutePending} onChange={value => onSourceChange(value || 'All')} />
        <FormDropdown label="City / Reporting Location" value={locationId} options={locationOptions.map(item => ({ value: String(item.locationId), label: item.displayName }))} placeholder="All locations" allowClear disabled={isRoutePending} onChange={onLocationIdChange} />
        <Input label="Area / Locality" value={location} onChange={event => onLocationChange(event.target.value)} placeholder="Andheri, Kothrud, JLT..." disabled={isRoutePending} />
        <FormDropdown label="Sub-status" value={subStatus === 'All' ? '' : subStatus} options={subStatusSuggestions.map(value => ({ value, label: value }))} placeholder="All Sub-statuses" allowClear disabled={isRoutePending} onChange={value => onSubStatusChange(value || 'All')} />
        <VehicleFilterSelects makeId={makeId} modelId={modelId} variantId={variantId} makes={makes} models={models} variants={variants} disabled={isRoutePending} labeled onMakeChange={onMakeChange} onModelChange={onModelChange} onVariantChange={onVariantChange} />
        <DateFilterInput label="Follow-up Date" value={followUpDate} onChange={onFollowUpDateChange} disabled={isRoutePending} />
        {quickFilter === 'newUnattended' && <DateFilterInput label="Inquiry Added Date" value={inquiryDate} onChange={onInquiryDateChange} disabled={isRoutePending} />}
        <DateFilterInput label="Visited Date" value={visitedDate} onChange={onVisitedDateChange} disabled={isRoutePending} />
        <Input label="Budget From" inputMode="numeric" value={formatIndianNumberInput(draftBudgetMin)} onChange={event => setDraftBudgetMin(normalizeIntegerInput(event.target.value))} placeholder="Minimum budget" disabled={isRoutePending} />
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 basis-full sm:basis-32 flex-1"><Input label="Budget To" inputMode="numeric" value={formatIndianNumberInput(draftBudgetMax)} onChange={event => setDraftBudgetMax(normalizeIntegerInput(event.target.value))} placeholder="Maximum budget" disabled={isRoutePending} /></div>
          <Btn className="shrink-0 whitespace-nowrap" variant="outline" size="sm" onClick={() => onBudgetApply(draftBudgetMin, draftBudgetMax)} disabled={isRoutePending || (draftBudgetMin === budgetMin && draftBudgetMax === budgetMax)}>Apply Budget</Btn>
        </div>
        <div className="flex flex-col gap-1 md:col-span-2">
          <label className="text-xs font-medium text-gray-600">Classification</label>
          <div className="flex flex-wrap gap-1.5">
            {['All', ...classifications].map(value => (
              <button key={value} onClick={() => onClassificationChange(value)} disabled={isRoutePending}
                className={`min-h-11 rounded-lg px-3 py-1.5 text-xs sm:min-h-0 font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${classification === value ? 'text-white shadow-sm' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}
                style={classification === value ? { backgroundColor: '#C8102E' } : {}}>
                {value}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1 md:col-span-2">
          <label className="text-xs font-medium text-gray-600">Status</label>
          <div className="flex flex-wrap gap-1.5">
            {['All', ...statuses].map(value => (
              <button key={value} onClick={() => onStatusChange(value)} disabled={isRoutePending}
                className={`min-h-11 rounded-lg px-3 py-1.5 text-xs sm:min-h-0 font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${status === value ? 'text-white shadow-sm' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}
                style={status === value ? { backgroundColor: '#1B2A6B' } : {}}>
                {inquiryStatusLabel(value)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 flex justify-end">
        <Btn variant="outline" size="sm" onClick={onReset} disabled={isRoutePending || !hasActiveFilters}>
          Reset Filters
        </Btn>
      </div>
    </FilterPanel>
  )
}
