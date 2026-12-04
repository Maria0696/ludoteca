# Deseos: los precios de cada tienda en la tarjeta (diseño corto)

## Por qué

Un deseo de PC recibe precios de Steam, Epic Games y Ubisoft, pero la tarjeta enseña solo uno (el de la oferta vigente o
el más barato del último día). Para ver los demás hay que abrir «Editar», que los enseña como historial. Ella quiere
verlos de un vistazo, sin abrir nada.

## Opciones consideradas

- **A. Una línea con todas las tiendas bajo el precio (elegida):** se ve dónde está más barato sin alargar la tarjeta.
- B. Una fila por tienda dentro de la plataforma: más clara con varias ofertas, pero vuelve a alargar la tarjeta.
- C. «3 tiendas ▸» que despliega la lista: compacta, pero sigue costando un clic.

## Diseño

- Solo si la plataforma tiene precios de **dos o más tiendas**: bajo la línea de tienda, fecha y objetivo, una línea
  con el último precio de cada tienda, del más barato al más caro: «Steam y Epic Games 19,99 € · Ubisoft 24,99 €».
- Tiendas con el mismo importe (y sin oferta, o con la misma) se juntan: «Steam, Epic Games y Ubisoft 19,99 €».
- Una tienda con oferta vigente lleva su descuento: «Steam 15,99 € −20 %» (vigente como en `currentOffer`).
- Si el último precio de una tienda es de otro día que el precio grande, lleva su fecha: «Game 59,99 € (12 nov)».
- La etiqueta grande y su línea no cambian. Con una sola tienda, nada nuevo.

## Decisiones mías (para revisar)

- Cuentan todas las tiendas con precio, también las apuntadas a mano («Game», «Amazon»), con su último precio.
