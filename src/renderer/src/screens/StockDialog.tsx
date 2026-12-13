import { Modal } from '../components/ui'
import { StockList } from './admin/StockPanel'

export default function StockDialog({ onClose }: { onClose: () => void }) {
  return <Modal title="المخزن" onClose={onClose} width="max-w-4xl"><StockList /></Modal>
}
