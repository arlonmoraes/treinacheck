type Props = {
  children: React.ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  disabled?: boolean
}

export default function Button({
  children,
  onClick,
  type = 'button',
  disabled = false,
}: Props) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="
        disabled:opacity-50
        disabled:cursor-not-allowed
        w-full
        bg-blue-600
        hover:bg-blue-700
        transition-all
        p-3
        rounded-xl
        font-semibold
        text-white
        shadow-lg
      "
    >
      {children}
    </button>
  )
}