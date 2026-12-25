import { useId } from 'react';
import { createPortal } from 'react-dom';

type DeleteConfirmDialogProps = {
  danger?: boolean;
  title: string;
  description: string;
  error: string | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** 沿用工作区现有的删除弹窗样式；仅在需要确认时挂载。 */
export function DeleteConfirmDialog({ danger, title, description, error, isDeleting, onCancel, onConfirm }: DeleteConfirmDialogProps) {
  const id = useId();
  return createPortal(
    <div className='conversation-dialog-overlay'
      onClick={(event) => {
        if (!isDeleting && event.target === event.currentTarget) onCancel();
      }}
      onKeyDown={(event) => {
        if (!isDeleting && event.key === 'Escape') onCancel();
      }}>
      <section className='conversation-dialog conversation-delete-dialog' data-danger={danger} role='alertdialog' aria-modal='true'
        aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}>
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={`${id}-description`}>{description}</p>
        {error && <p className='conversation-dialog-error' role='alert'>{error}</p>}
        <div className='conversation-dialog-actions'>
          <button type='button' autoFocus disabled={isDeleting} onClick={onCancel}>取消</button>
          <button className='conversation-delete-confirm' type='button' disabled={isDeleting} onClick={onConfirm}>
            {isDeleting ? '正在删除' : '确定删除'}
          </button>
        </div>
      </section>
    </div>, document.body,
  );
}
