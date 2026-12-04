import React from 'react';
import { ChevronRight, ChevronLeft } from 'lucide-react';

interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

/**
 * شريط ترقيم الصفحات الموحد للقوائم والجداول الطويلة (M-06)
 */
export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const startIdx = (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, currentPage * pageSize);

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0.75rem',
        marginTop: '1rem',
        paddingTop: '0.85rem',
        borderTop: '1px solid var(--border-color)',
        fontSize: '0.84rem',
        color: 'var(--text-muted)',
      }}
    >
      <span>
        عرض <strong>{startIdx}</strong>–<strong>{endIdx}</strong> من أصل <strong>{totalItems}</strong> سجل
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage <= 1}
          className="btn btn-outline"
          style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem', opacity: currentPage <= 1 ? 0.5 : 1 }}
        >
          <ChevronRight size={15} />
          <span>السابق</span>
        </button>

        <span style={{ padding: '0 0.5rem', fontWeight: 700, color: 'var(--text-main)' }}>
          صفحة {currentPage} / {totalPages}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
          disabled={currentPage >= totalPages}
          className="btn btn-outline"
          style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem', opacity: currentPage >= totalPages ? 0.5 : 1 }}
        >
          <span>التالي</span>
          <ChevronLeft size={15} />
        </button>
      </div>
    </div>
  );
};
