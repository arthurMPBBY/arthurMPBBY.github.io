/**
 * Livro de ofertas com prioridade de preço e, no mesmo preço, de chegada.
 * Preços são inteiros em centavos, para nunca comparar ponto flutuante.
 */
export type Side = 'buy' | 'sell';

export interface Order {
  id: number;
  side: Side;
  price: number;
  quantity: number;
  owner: string;
}

export interface Trade {
  price: number;
  quantity: number;
  aggressor: Side;
  buyer: string;
  seller: string;
}

export interface Level {
  price: number;
  quantity: number;
}

export class OrderBook {
  /** Cada lado fica ordenado do melhor preço para o pior. */
  private readonly sides: Record<Side, Order[]> = { buy: [], sell: [] };
  private nextId = 1;

  /** Executa o que cruzar e deixa o resto no livro. */
  limit(side: Side, price: number, quantity: number, owner: string): { id: number; trades: Trade[]; resting: number } {
    assertPositiveInteger(price, 'preço');
    const { trades, remaining } = this.match(side, quantity, owner, price);
    const id = this.nextId++;
    if (remaining > 0) this.insert({ id, side, price, quantity: remaining, owner });
    return { id, trades, resting: remaining };
  }

  /** Executa contra o que houver. O que sobrar é descartado. */
  market(side: Side, quantity: number, owner: string): { trades: Trade[]; unfilled: number } {
    const { trades, remaining } = this.match(side, quantity, owner, null);
    return { trades, unfilled: remaining };
  }

  cancel(id: number): boolean {
    for (const queue of Object.values(this.sides)) {
      const index = queue.findIndex((order) => order.id === id);
      if (index >= 0) {
        queue.splice(index, 1);
        return true;
      }
    }
    return false;
  }

  best(side: Side): number | null {
    return this.sides[side][0]?.price ?? null;
  }

  orders(owner: string): Order[] {
    return [...this.sides.buy, ...this.sides.sell].filter((order) => order.owner === owner);
  }

  size(side: Side): number {
    return this.sides[side].length;
  }

  /** Quantidade somada por preço, do melhor para o pior. */
  depth(side: Side, limit: number): Level[] {
    const levels: Level[] = [];
    for (const order of this.sides[side]) {
      const last = levels.at(-1);
      if (last?.price === order.price) last.quantity += order.quantity;
      else if (levels.length === limit) break;
      else levels.push({ price: order.price, quantity: order.quantity });
    }
    return levels;
  }

  /** Tira a ordem mais antiga do pior preço. Serve para o simulador não crescer sem fim. */
  dropWorst(side: Side, owner: string): void {
    const queue = this.sides[side];
    const index = queue.findLastIndex((order) => order.owner === owner);
    if (index >= 0) queue.splice(index, 1);
  }

  private match(side: Side, quantity: number, owner: string, limit: number | null) {
    assertPositiveInteger(quantity, 'quantidade');
    const opposite = this.sides[side === 'buy' ? 'sell' : 'buy'];
    const trades: Trade[] = [];
    let remaining = quantity;
    while (remaining > 0 && opposite.length > 0) {
      const resting = opposite[0]!;
      if (limit !== null && (side === 'buy' ? resting.price > limit : resting.price < limit)) break;
      const filled = Math.min(remaining, resting.quantity);
      remaining -= filled;
      resting.quantity -= filled;
      trades.push({
        price: resting.price,
        quantity: filled,
        aggressor: side,
        buyer: side === 'buy' ? owner : resting.owner,
        seller: side === 'sell' ? owner : resting.owner,
      });
      if (resting.quantity === 0) opposite.shift();
    }
    return { trades, remaining };
  }

  private insert(order: Order): void {
    const queue = this.sides[order.side];
    const worse = (other: Order) => (order.side === 'buy' ? other.price < order.price : other.price > order.price);
    const index = queue.findIndex(worse);
    queue.splice(index < 0 ? queue.length : index, 0, order);
  }
}

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(`${name} precisa ser um inteiro positivo`);
}
