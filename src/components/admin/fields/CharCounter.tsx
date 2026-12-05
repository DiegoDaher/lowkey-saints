/**
 * Contador de caracteres que aparece al pasar el 80 % del límite, para que el
 * admin entienda por qué el campo ya no acepta más texto. Va dentro del
 * <label>, así que se oculta del nombre accesible (aria-hidden) y el campo lo
 * enlaza con aria-describedby, que sí lee el texto aunque esté oculto.
 */
export default function CharCounter({
  id,
  length,
  max,
}: {
  id: string;
  length: number;
  max: number;
}) {
  const visible = length >= Math.ceil(max * 0.8);
  return (
    <small
      id={id}
      className="admin-char-counter"
      aria-hidden="true"
      data-full={length >= max || undefined}
    >
      {visible ? `${length}/${max} caracteres` : ""}
    </small>
  );
}
