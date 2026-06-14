// Nama: Mochamad Gathan Elvin Herianto 
// NIM: 24110400017
// Deskripsi: Implementasi REST API - UTS Web Advanced Development (Personal Finance API)

const express = require('express');
const { PrismaClient } = require('@prisma/client');

const app = express();
const prisma = new PrismaClient();

app.use(express.json());

// ==========================================
// SOAL 1 - WALLET ENDPOINTS
// ==========================================

// 1a. GET /wallets - Ambil semua wallet, urutan createdAt desc
app.get('/wallets', async (req, res) => {
  try {
    const wallets = await prisma.wallet.findMany({
      orderBy: {
        createdAt: 'desc',
      },
    });
    res.status(200).json(wallets);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 1b. POST /wallets - Buat wallet baru dengan validasi name
app.post('/wallets', async (req, res) => {
  const { name, currency } = req.body;

  if (!name || name.trim() === "") {
    return res.status(400).json({ error: "name wajib diisi" });
  }

  try {
    const newWallet = await prisma.wallet.create({
      data: {
        name,
        currency: currency || undefined, // Menggunakan default schema jika currency kosong
      },
    });
    res.status(201).json(newWallet);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 1c. DELETE /wallets/:id - Hapus seluruh transaksi wallet terlebih dahulu, baru hapus wallet-nya
app.delete('/wallets/:id', async (req, res) => {
  const walletId = parseInt(req.params.id);

  try {
    const walletExists = await prisma.wallet.findUnique({
      where: { id: walletId },
    });

    if (!walletExists) {
      return res.status(404).json({ error: "Wallet tidak ditemukan" });
    }

    // Hapus relasi transaksi terlebih dahulu agar tidak melanggar foreign key constraint
    await prisma.transaction.deleteMany({
      where: { walletId: walletId },
    });

    // Baru hapus induk wallet-nya
    await prisma.wallet.delete({
      where: { id: walletId },
    });

    res.sendStatus(204);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// SOAL 2 - TRANSACTION ENDPOINTS
// ==========================================

// 2a. GET /wallets/:id/transactions - Ambil transaksi milik wallet tertentu, date descending
app.get('/wallets/:id/transactions', async (req, res) => {
  const walletId = parseInt(req.params.id);

  try {
    const walletExists = await prisma.wallet.findUnique({
      where: { id: walletId },
    });

    if (!walletExists) {
      return res.status(404).json({ error: "Wallet tidak ditemukan" });
    }

    const transactions = await prisma.transaction.findMany({
      where: { walletId: walletId },
      orderBy: {
        date: 'desc',
      },
    });

    res.status(200).json(transactions);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2b. POST /wallets/:id/transactions - Tambah transaksi ke wallet dengan 4 aturan validasi resmi
app.post('/wallets/:id/transactions', async (req, res) => {
  const walletId = parseInt(req.params.id);
  const { amount, type, category, date, note } = req.body;

  try {
    // 1. Validasi keberadaan wallet
    const walletExists = await prisma.wallet.findUnique({
      where: { id: walletId },
    });

    if (!walletExists) {
      return res.status(404).json({ error: "Wallet tidak ditemukan" });
    }

    // 2. Validasi field wajib ada
    if (amount === undefined || !type || !category || !date) {
      return res.status(400).json({ error: "amount, type, category, dan date wajib diisi" });
    }

    // 3. Validasi tipe transaksi (harus income atau expense)
    if (type !== "income" && type !== "expense") {
      return res.status(400).json({ error: "type harus \"income\" atau \"expense\"" });
    }

    // 4. Validasi nominal angka (harus lebih dari 0)
    if (parseFloat(amount) <= 0) {
      return res.status(400).json({ error: "amount harus lebih dari 0" });
    }

    const newTransaction = await prisma.transaction.create({
      data: {
        amount: parseFloat(amount),
        type,
        category,
        date: new Date(date),
        note: note || null,
        walletId,
      },
    });

    res.status(201).json(newTransaction);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2c. DELETE /transactions/:id + BONUS (+5 Poin)
// Mengembalikan data transaksi yang terhapus lengkap dengan nama wallet asalnya
app.delete('/transactions/:id', async (req, res) => {
  const id = parseInt(req.params.id);

  try {
    const transaction = await prisma.transaction.findUnique({
      where: { id },
      include: {
        wallet: {
          select: { name: true }
        }
      }
    });

    if (!transaction) {
      return res.status(404).json({ error: "Transaksi tidak ditemukan" });
    }

    await prisma.transaction.delete({
      where: { id },
    });

    // Response dengan struktur data Bonus (Status 200)
    res.status(200).json({
      deleted: {
        id: transaction.id,
        amount: transaction.amount,
        type: transaction.type,
        category: transaction.category,
        note: transaction.note,
        date: transaction.date,
        createdAt: transaction.createdAt,
        walletId: transaction.walletId,
        wallet: {
          name: transaction.wallet.name
        }
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// SOAL 3 - BALANCE & SUMMARY (DERIVED DATA)
// ==========================================

// 3a. GET /wallets/:id/balance - Akumulasi hitungan totalIncome, totalExpense, dan balance wallet
app.get('/wallets/:id/balance', async (req, res) => {
  const walletId = parseInt(req.params.id);

  try {
    const wallet = await prisma.wallet.findUnique({
      where: { id: walletId },
      include: { transactions: true },
    });

    if (!wallet) {
      return res.status(404).json({ error: "Wallet tidak ditemukan" });
    }

    let totalIncome = 0;
    let totalExpense = 0;

    wallet.transactions.forEach(t => {
      if (t.type === 'income') totalIncome += t.amount;
      if (t.type === 'expense') totalExpense += t.amount;
    });

    res.status(200).json({
      walletId: wallet.id,
      walletName: wallet.name,
      totalIncome,
      totalExpense,
      balance: totalIncome - totalExpense,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3b. GET /wallets/:id/summary - Logika pengelompokan (grouping) kategori via JavaScript
app.get('/wallets/:id/summary', async (req, res) => {
  const walletId = parseInt(req.params.id);

  try {
    const wallet = await prisma.wallet.findUnique({
      where: { id: walletId },
      include: { transactions: true },
    });

    if (!wallet) {
      return res.status(404).json({ error: "Wallet tidak ditemukan" });
    }

    const groups = {};

    wallet.transactions.forEach(t => {
      if (!groups[t.category]) {
        groups[t.category] = {
          category: t.category,
          count: 0,
          totalAmount: 0,
          types: { income: 0, expense: 0 }
        };
      }

      groups[t.category].count += 1;
      groups[t.category].totalAmount += t.amount;
      
      if (t.type === 'income') groups[t.category].types.income += 1;
      if (t.type === 'expense') groups[t.category].types.expense += 1;
    });

    const summaryArray = Object.values(groups).map(g => ({
      category: g.category,
      count: g.count,
      totalAmount: g.totalAmount,
      avgAmount: parseFloat((g.totalAmount / g.count).toFixed(2)),
      types: g.types
    }));

    res.status(200).json({
      walletId: wallet.id,
      walletName: wallet.name,
      summary: summaryArray
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Jalankan Server Utama
const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server berjalan di port ${PORT}`);
});